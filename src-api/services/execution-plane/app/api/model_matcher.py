"""Model Matcher API — mirrors mocks/execution-plane model-matcher routes."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated

import structlog
from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel

from app.auth import require_bearer
from app.config import Settings, should_run_live_model_matcher
from app.core.job_launch import load_model_matcher, schedule_model_matcher
from app.core.job_store import TERMINAL_STATUSES
from app.core.model_matcher_job_registry import ModelMatcherJobEntry, ModelMatcherJobRegistry
from app.core.model_matcher_submit_payload import (
    ContractValidationError,
    parse_model_matcher_submit_payload,
)

router = APIRouter(prefix="/model-matcher", tags=["model-matcher"])
logger = structlog.get_logger()


class CancelResponse(BaseModel):
    job_id: str
    cancelled: bool


def _registry(request: Request) -> ModelMatcherJobRegistry:
    return request.app.state.model_matcher_registry


def _auth_dep(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    settings: Settings = request.app.state.settings
    require_bearer(authorization, token=settings.internal_service_token)


AuthDep = Annotated[None, Depends(_auth_dep)]


async def post_model_matcher_run(
    request: Request,
    _: AuthDep,
    registry: Annotated[ModelMatcherJobRegistry, Depends(_registry)],
) -> dict[str, str]:
    try:
        body = await request.json()
    except Exception as err:
        raise HTTPException(status_code=400, detail={"error": "invalid_json"}) from err

    try:
        payload = parse_model_matcher_submit_payload(body)
    except ContractValidationError as err:
        raise HTTPException(
            status_code=422,
            detail={"error": "schema_violation", "contract": err.contract, "issues": err.issues},
        ) from err

    settings: Settings = request.app.state.settings
    existing = await load_model_matcher(request.app, payload.job_id)
    if existing and existing.status not in TERMINAL_STATUSES:
        schedule_model_matcher(request.app, existing)
        await request.app.state.job_store.drain()
        return {
            "job_id": payload.job_id,
            "status": "queued",
            "scenario": existing.scenario_name or settings.default_scenario,
        }
    if existing is not None:
        # A finished match is one record. The next submit replaces its result.
        await request.app.state.job_store.clear_checkpoints(payload.job_id)

    metadata = payload.metadata or {}
    explicit_scenario = metadata.get("mock_scenario")
    explicit = explicit_scenario if isinstance(explicit_scenario, str) else None
    use_live = explicit is None and should_run_live_model_matcher(settings, payload.models)
    scenario_name = explicit if explicit is not None else ("openrouter" if use_live else settings.default_scenario)

    entry = registry.register(
        job_id=payload.job_id,
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
        scenario_name=scenario_name,
    )
    schedule_model_matcher(request.app, entry)
    await request.app.state.job_store.drain()
    logger.info(
        "model matcher starting",
        workflow="model_matcher",
        phase="accept",
        job_id=payload.job_id,
        org_id=payload.organization_id,
        scenario=scenario_name,
        live=use_live,
        model_count=len(payload.models),
    )
    return {"job_id": payload.job_id, "status": "queued", "scenario": scenario_name}


def model_matcher_status_body(entry: ModelMatcherJobEntry) -> dict[str, object]:
    """Status fields are optional strings in the contract, so unset values are omitted."""
    body: dict[str, object] = {
        "job_id": entry.job_id,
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
    return body


async def get_model_matcher_status(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[ModelMatcherJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_model_matcher(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return model_matcher_status_body(entry)


async def get_model_matcher_results(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[ModelMatcherJobRegistry, Depends(_registry)],
) -> dict[str, object]:
    del registry
    entry = await load_model_matcher(request.app, job_id)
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


async def cancel_model_matcher(
    job_id: str,
    request: Request,
    _: AuthDep,
    registry: Annotated[ModelMatcherJobRegistry, Depends(_registry)],
) -> CancelResponse:
    entry = await load_model_matcher(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    cancelled = registry.cancel(job_id)
    if cancelled:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
    return CancelResponse(job_id=job_id, cancelled=cancelled)


def _register_routes(api_router: APIRouter) -> None:
    api_router.add_api_route(
        "/run",
        post_model_matcher_run,
        methods=["POST"],
        status_code=202,
        response_model=None,
    )
    api_router.add_api_route(
        "/{job_id}/status",
        get_model_matcher_status,
        methods=["GET"],
    )
    api_router.add_api_route(
        "/{job_id}/results",
        get_model_matcher_results,
        methods=["GET"],
    )
    api_router.add_api_route(
        "/{job_id}/cancel",
        cancel_model_matcher,
        methods=["POST"],
        response_model=CancelResponse,
    )


_register_routes(router)
