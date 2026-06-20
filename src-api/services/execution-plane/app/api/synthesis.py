"""Golden synthesis API — mirrors mocks/execution-plane synthesis routes."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from app.auth import require_bearer
from app.config import Settings
from app.core.synthesis_job_registry import SynthesisJobRegistry
from app.core.synthesis_runner import run_mock_synthesis
from app.core.synthesis_submit_payload import (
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


@router.post("/run", status_code=202)
async def post_synthesis_run(
    request: Request,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> dict[str, str]:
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

    existing = registry.get(payload.job_id)
    if existing and existing.status not in ("ready_for_review", "failed", "cancelled"):
        raise HTTPException(
            status_code=409,
            detail={"error": "job_already_active", "job_id": payload.job_id},
        )

    entry = registry.register(
        job_id=payload.job_id,
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
    )

    async def run_job() -> None:
        try:
            await run_mock_synthesis(
                payload=payload,
                registry=registry,
                abort_event=entry.abort_event,
            )
        except Exception as err:  # noqa: BLE001
            logger.error("synthesis runner failed", job_id=payload.job_id, err=str(err))

    task = asyncio.create_task(run_job())
    registry.attach_task(payload.job_id, task)

    logger.info("mock synthesis starting", job_id=payload.job_id)
    return {"job_id": payload.job_id, "status": "queued"}


@router.get("/{job_id}/status")
async def get_synthesis_status(
    job_id: str,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    entry = registry.get(job_id)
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
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    if entry.status != "ready_for_review":
        raise HTTPException(
            status_code=409,
            detail={"job_id": job_id, "status": entry.status, "error": "results_not_ready"},
        )
    if not entry.draft_samples:
        raise HTTPException(status_code=500, detail={"job_id": job_id, "error": "results_missing"})
    return {
        "job_id": job_id,
        "status": "ready_for_review",
        "draft_samples": [sample.model_dump() for sample in entry.draft_samples],
    }


@router.post("/{job_id}/cancel")
async def post_synthesis_cancel(
    job_id: str,
    _: AuthDep,
    registry: Annotated[SynthesisJobRegistry, Depends(_registry)],
) -> CancelResponse:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    cancelled = registry.cancel(job_id)
    if cancelled:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
    return CancelResponse(job_id=job_id, cancelled=cancelled)
