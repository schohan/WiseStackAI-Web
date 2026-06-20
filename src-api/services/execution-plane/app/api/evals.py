"""Eval job API — mirrors mocks/execution-plane routes."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from app.auth import require_bearer
from app.config import Settings, get_settings
from app.core.evaluation_runtime import EvaluationRuntime
from app.core.job_registry import JobRegistry
from app.core.scenarios import get_scenario
from app.core.submit_payload import ContractValidationError, parse_eval_submit_payload

router = APIRouter(prefix="/evals", tags=["evals"])
logger = structlog.get_logger()


class CancelResponse(BaseModel):
    job_id: str
    cancelled: bool


def _registry(request: Request) -> JobRegistry:
    return request.app.state.job_registry


def _settings_dep() -> Settings:
    return get_settings()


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


@router.post("/run", status_code=202)
async def post_eval_run(
    request: Request,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
    settings: Annotated[Settings, Depends(_settings_dep)],
) -> dict[str, object]:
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

    scenario_name = _mock_scenario_name(payload, settings)
    use_mock = scenario_name is not None
    if use_mock:
        scenario = get_scenario(scenario_name)
        if not scenario:
            raise HTTPException(
                status_code=400,
                detail={"error": "unknown_scenario", "scenario": scenario_name},
            )
        mode_label = scenario_name
    else:
        mode_label = "runtime"

    existing = registry.get(payload.run_id)
    if existing and existing.status not in ("completed", "failed", "cancelled"):
        raise HTTPException(
            status_code=409,
            detail={"error": "job_already_active", "job_id": payload.run_id},
        )

    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name=mode_label,
        payload=payload,
    )

    async def run_job() -> None:
        try:
            if use_mock:
                await scenario(
                    {
                        "payload": payload,
                        "registry": registry,
                        "abort_event": entry.abort_event,
                    }
                )
            else:
                runtime = EvaluationRuntime(
                    payload=payload,
                    registry=registry,
                    abort_event=entry.abort_event,
                    max_concurrent_records=settings.max_concurrent_records_per_run,
                )
                await runtime.run()
        except Exception as err:  # noqa: BLE001
            logger.error("eval job failed", run_id=payload.run_id, err=str(err))

    task = asyncio.create_task(run_job())
    registry.attach_task(payload.run_id, task)

    logger.info(
        "eval job starting",
        run_id=payload.run_id,
        mode=mode_label,
        mock=use_mock,
    )
    response: dict[str, object] = {"job_id": payload.run_id, "status": "queued"}
    if use_mock:
        response["scenario"] = scenario_name
    else:
        response["mode"] = "runtime"
    return response


@router.get("/{job_id}/status")
async def get_eval_status(
    job_id: str,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object]:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    response: dict[str, object] = {
        "job_id": job_id,
        "status": entry.status,
        "progress": entry.progress,
        "message": entry.message,
        "started_at": entry.started_at.isoformat(),
        "completed_at": entry.completed_at.isoformat() if entry.completed_at else None,
        "error_message": entry.error_message,
    }
    if entry.trace_events:
        response["trace_event_count"] = len(entry.trace_events)
    return response


@router.get("/{job_id}/trace")
async def get_eval_trace(
    job_id: str,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object]:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return {
        "job_id": job_id,
        "events": [event.model_dump() for event in entry.trace_events],
    }


@router.get("/{job_id}/results")
async def get_eval_results(
    job_id: str,
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> dict[str, object]:
    entry = registry.get(job_id)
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
    _: AuthDep,
    registry: Annotated[JobRegistry, Depends(_registry)],
) -> CancelResponse:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    cancelled = registry.cancel(job_id)
    return CancelResponse(job_id=job_id, cancelled=cancelled)
