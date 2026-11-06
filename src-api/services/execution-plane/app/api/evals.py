"""Eval job API — mirrors mocks/execution-plane routes."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.auth import require_bearer
from app.config import Settings
from app.core.evaluation_runtime import status_error_message
from app.core.job_launch import eval_submit_view, load_eval, schedule_eval
from app.core.job_registry import JobEntry, JobRegistry
from app.core.job_store import TERMINAL_STATUSES
from app.core.scenarios import get_scenario
from app.core.submit_payload import ContractValidationError, parse_eval_submit_payload

router = APIRouter(prefix="/evals", tags=["evals"])
logger = structlog.get_logger()


class CancelResponse(BaseModel):
    job_id: str
    cancelled: bool


def _registry(request: Request) -> JobRegistry:
    return request.app.state.job_registry


def _auth_dep(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    settings: Settings = request.app.state.settings
    require_bearer(authorization, token=settings.internal_service_token)


AuthDep = Annotated[None, Depends(_auth_dep)]


def _mock_scenario_name(payload, settings: Settings) -> str | None:
    metadata = payload.eval_config.metadata if payload.eval_config else None
    if isinstance(metadata, dict) and metadata.get("mock_scenario") is not None:
        return str(metadata["mock_scenario"])
    return None


@router.post("/run", status_code=202, response_model=None)
async def post_eval_run(
    request: Request,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object] | JSONResponse:
    try:
        body = await request.json()
    except Exception as err:
        raise HTTPException(status_code=400, detail={"error": "invalid_json"}) from err

    try:
        payload = parse_eval_submit_payload(body)
    except ContractValidationError as err:
        raise HTTPException(
            status_code=422,
            detail={"error": "schema_violation", "contract": err.contract, "issues": err.issues},
        ) from err

    settings: Settings = request.app.state.settings
    scenario_name = _mock_scenario_name(payload, settings)
    if scenario_name is not None:
        if get_scenario(scenario_name) is None:
            raise HTTPException(
                status_code=400,
                detail={"error": "unknown_scenario", "scenario": scenario_name},
            )
        mode_label = scenario_name
    else:
        mode_label = "runtime"

    existing = await load_eval(request.app, payload.run_id)
    if existing and existing.status in TERMINAL_STATUSES:
        return JSONResponse(status_code=200, content=eval_submit_view(existing, acknowledge=False))
    if existing:
        schedule_eval(request.app, existing)
        await request.app.state.job_store.drain()
        return eval_submit_view(existing, acknowledge=True)

    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name=mode_label,
        payload=payload,
    )
    schedule_eval(request.app, entry)
    await request.app.state.job_store.drain()

    logger.info(
        "eval job starting",
        workflow="evaluation",
        phase="accept",
        run_id=payload.run_id,
        job_id=payload.run_id,
        org_id=payload.agent_config.organization_id,
        mode=mode_label,
        mock=mode_label != "runtime",
    )
    return eval_submit_view(entry, acknowledge=True)


def eval_status_body(job_id: str, entry: JobEntry) -> dict[str, object]:
    """Unset status strings are omitted. The web contract rejects JSON null."""
    body: dict[str, object] = {
        "job_id": job_id,
        "status": entry.status,
        "progress": entry.progress,
        "started_at": entry.started_at.isoformat(),
    }
    if entry.message is not None:
        body["message"] = entry.message
    if entry.completed_at is not None:
        body["completed_at"] = entry.completed_at.isoformat()
    if entry.error_message is not None:
        body["error_message"] = entry.error_message
    if entry.trace_events:
        body["trace_event_count"] = len(entry.trace_events)
    return body


@router.get("/{job_id}/status")
async def get_eval_status(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_eval(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    body = eval_status_body(job_id, entry)
    if entry.status == "failed" and entry.error_message in {None, "all units failed", "evaluation failed"}:
        rows = await request.app.state.job_store.list_checkpoints(job_id)
        errors = [
            str(row.payload.get("error")).strip()
            for row in rows
            if row.state == "failed_permanent"
            and isinstance(row.payload.get("error"), str)
            and str(row.payload.get("error")).strip()
        ]
        detail = status_error_message(errors)
        if detail != "all units failed":
            body["error_message"] = detail
    return body


@router.get("/{job_id}/trace")
async def get_eval_trace(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_eval(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return {
        "job_id": job_id,
        "events": [event.model_dump() for event in entry.trace_events],
    }


@router.get("/{job_id}/results")
async def get_eval_results(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_eval(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    if entry.status != "completed":
        raise HTTPException(
            status_code=409,
            detail={"job_id": job_id, "status": entry.status, "error": "results_not_ready"},
        )
    if not entry.results:
        raise HTTPException(status_code=500, detail={"job_id": job_id, "error": "results_missing"})
    return {
        "job_id": job_id,
        "status": "completed",
        "summary": entry.results.summary,
        "results": [row.model_dump() for row in entry.results.results],
    }


@router.post("/{job_id}/cancel")
async def post_eval_cancel(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> CancelResponse:
    entry = await load_eval(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    cancelled = registry.cancel(job_id)
    if cancelled:
        await request.app.state.job_store.drain()
    return CancelResponse(job_id=job_id, cancelled=cancelled)
