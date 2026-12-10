"""Golden synthesis API — mirrors test/support/execution-plane synthesis routes."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from app.auth import require_bearer
from app.config import Settings
from app.jobs.job_launch import load_synthesis, schedule_synthesis
from app.jobs.job_store import TERMINAL_STATUSES
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
from app.jobs.synthesis.synthesis_submit_payload import (
    ContractValidationError,
    parse_synthesis_submit_payload,
)

router = APIRouter(prefix="/synthesis", tags=["synthesis"])
logger = structlog.get_logger()


class CancelResponse(BaseModel):
    job_id: str
    cancelled: bool


def _registry(request: Request) -> SynthesisJobRegistry:
    return request.app.state.synthesis_registry


def _auth_dep(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    settings: Settings = request.app.state.settings
    require_bearer(authorization, token=settings.internal_service_token)


AuthDep = Annotated[None, Depends(_auth_dep)]


@router.post("/run", status_code=202, response_model=None)
async def post_synthesis_run(
    request: Request,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> dict[str, str] | JSONResponse:
    try:
        body = await request.json()
    except Exception as err:
        raise HTTPException(status_code=400, detail={"error": "invalid_json"}) from err

    try:
        payload = parse_synthesis_submit_payload(body)
    except ContractValidationError as err:
        raise HTTPException(
            status_code=422,
            detail={"error": "schema_violation", "contract": err.contract, "issues": err.issues},
        ) from err

    settings: Settings = request.app.state.settings
    existing = await load_synthesis(request.app, payload.job_id)
    if existing and existing.status in TERMINAL_STATUSES:
        return JSONResponse(
            status_code=200,
            content={
                "job_id": payload.job_id,
                "status": existing.status,
                "scenario": existing.scenario_name or "mock",
            },
        )
    if existing:
        return {
            "job_id": payload.job_id,
            "status": "queued",
            "scenario": existing.scenario_name or "mock",
        }

    scenario_name = "live" if settings.synthesis_mode == "live" else "mock"
    entry = registry.register(
        job_id=payload.job_id,
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
        scenario_name=scenario_name,
    )
    schedule_synthesis(request.app, entry)
    await request.app.state.job_store.drain()

    logger.info(
        "synthesis starting",
        workflow="synthesis",
        phase="accept",
        job_id=payload.job_id,
        org_id=payload.organization_id,
        mode=payload.mode,
        scenario=scenario_name,
    )
    return {"job_id": payload.job_id, "status": "queued", "scenario": scenario_name}


@router.get("/{job_id}/status")
async def get_synthesis_status(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_synthesis(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return {
        "job_id": job_id,
        "status": entry.status,
        "progress": entry.progress,
        "message": entry.message,
        "started_at": entry.started_at.isoformat(),
        "completed_at": entry.completed_at.isoformat() if entry.completed_at else None,
        "error_message": entry.error_message,
    }


@router.get("/{job_id}/results")
async def get_synthesis_results(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_synthesis(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    if entry.status != "ready_for_review":
        raise HTTPException(
            status_code=409,
            detail={"job_id": job_id, "status": entry.status, "error": "results_not_ready"},
        )
    if entry.draft_criteria:
        return {
            "job_id": job_id,
            "status": "ready_for_review",
            "draft_samples": [],
            "draft_criteria": entry.draft_criteria,
        }
    if not entry.draft_samples:
        raise HTTPException(status_code=500, detail={"job_id": job_id, "error": "results_missing"})
    return {
        "job_id": job_id,
        "status": "ready_for_review",
        "draft_samples": [sample.model_dump(exclude_none=True) for sample in entry.draft_samples],
    }


@router.post("/{job_id}/cancel")
async def post_synthesis_cancel(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> CancelResponse:
    entry = await load_synthesis(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    cancelled = registry.cancel(job_id)
    if cancelled:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
        await request.app.state.job_store.drain()
    return CancelResponse(job_id=job_id, cancelled=cancelled)
