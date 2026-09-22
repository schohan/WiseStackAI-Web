"""Model trial API — mirrors mocks/execution-plane trial routes."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from app.auth import require_bearer
from app.config import Settings, is_openrouter_trials_enabled
from app.core.trial_job_registry import TrialJobRegistry
from app.core.trial_live_runner import create_openrouter_chat_fn, run_live_trial
from app.core.trial_runner import run_mock_trial
from app.core.trial_submit_payload import (
    ContractValidationError,
    parse_trial_submit_payload,
)

router = APIRouter(prefix="/trials", tags=["trials"])
logger = structlog.get_logger()


class CancelResponse(BaseModel):
    job_id: str
    cancelled: bool


def _registry(request: Request) -> TrialJobRegistry:
    return request.app.state.trial_registry


def _auth_dep(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    settings: Settings = request.app.state.settings
    require_bearer(authorization, token=settings.internal_service_token)


AuthDep = Annotated[None, Depends(_auth_dep)]


@router.post("/run", status_code=202)
async def post_trial_run(
    request: Request,
    _: AuthDep,
    registry: Annotated[TrialJobRegistry, Depends(_registry)],
) -> dict[str, str]:
    try:
        body = await request.json()
    except Exception as err:
        raise HTTPException(status_code=400, detail={"error": "invalid_json"}) from err

    try:
        payload = parse_trial_submit_payload(body)
    except ContractValidationError as err:
        raise HTTPException(
            status_code=422,
            detail={"error": "schema_violation", "contract": err.contract, "issues": err.issues},
        ) from err

    existing = registry.get(payload.job_id)
    if existing and existing.status not in ("completed", "failed", "cancelled"):
        raise HTTPException(
            status_code=409,
            detail={"error": "job_already_active", "job_id": payload.job_id},
        )

    settings: Settings = request.app.state.settings
    metadata = payload.metadata or {}
    explicit_scenario = metadata.get("mock_scenario")
    explicit = explicit_scenario if isinstance(explicit_scenario, str) else None
    use_live = explicit is None and is_openrouter_trials_enabled(settings)
    scenario_name = explicit if explicit is not None else ("openrouter" if use_live else settings.default_scenario)

    entry = registry.register(
        job_id=payload.job_id,
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
        scenario_name=scenario_name,
    )

    async def run_job() -> None:
        try:
            if use_live:
                await run_live_trial(
                    payload=payload,
                    registry=registry,
                    abort_event=entry.abort_event,
                    chat=create_openrouter_chat_fn(settings, entry.abort_event),
                )
            else:
                await run_mock_trial(
                    payload=payload,
                    registry=registry,
                    abort_event=entry.abort_event,
                    scenario_name=scenario_name,
                )
        except asyncio.CancelledError:
            registry.set_status(
                payload.job_id, "cancelled", completed_at=datetime.now(UTC)
            )
        except Exception as err:  # noqa: BLE001
            logger.error("trial runner failed", job_id=payload.job_id, err=str(err))
            registry.set_status(
                payload.job_id,
                "failed",
                completed_at=datetime.now(UTC),
                error_message=str(err),
            )

    task = asyncio.create_task(run_job())
    registry.attach_task(payload.job_id, task)
    logger.info(
        "trial starting",
        job_id=payload.job_id,
        scenario=scenario_name,
        live=use_live,
    )
    return {"job_id": payload.job_id, "status": "queued", "scenario": scenario_name}


@router.get("/{job_id}/status")
async def get_trial_status(
    job_id: str,
    _: AuthDep,
    registry: Annotated[TrialJobRegistry, Depends(_registry)],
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
async def get_trial_results(
    job_id: str,
    _: AuthDep,
    registry: Annotated[TrialJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    if entry.status != "completed":
        raise HTTPException(
            status_code=409,
            detail={"job_id": job_id, "status": entry.status, "error": "results_not_ready"},
        )
    body: dict[str, object] = {
        "job_id": job_id,
        "status": "completed",
        "outputs": [row.model_dump(exclude_none=True) for row in (entry.outputs or [])],
    }
    if entry.error_message:
        body["error_message"] = entry.error_message
    return body


@router.post("/{job_id}/cancel")
async def cancel_trial(
    job_id: str,
    _: AuthDep,
    registry: Annotated[TrialJobRegistry, Depends(_registry)],
) -> CancelResponse:
    entry = registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    cancelled = registry.cancel(job_id)
    if cancelled:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
    return CancelResponse(job_id=job_id, cancelled=cancelled)
