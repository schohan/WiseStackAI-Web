"""Admin introspection API — jobs persisted in the execution-plane store."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.auth import require_bearer
from app.config import Settings
from app.jobs.evaluations.job_registry import JobEntry, JobRegistry
from app.jobs.job_launch import load_eval, load_model_matcher, load_synthesis
from app.jobs.job_store import JobStore
from app.jobs.model_matcher.model_matcher_job_registry import (
    ModelMatcherJobEntry,
    ModelMatcherJobRegistry,
)
from app.jobs.secrets import redact_secrets
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobEntry, SynthesisJobRegistry

router = APIRouter(prefix="/admin", tags=["admin"])


def _eval_registry(request: Request) -> JobRegistry:
    return request.app.state.job_registry


def _synthesis_registry(request: Request) -> SynthesisJobRegistry:
    return request.app.state.synthesis_registry


def _model_matcher_registry(request: Request) -> ModelMatcherJobRegistry:
    return request.app.state.model_matcher_registry


def _auth_dep(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    settings: Settings = request.app.state.settings
    require_bearer(authorization, token=settings.internal_service_token)


AuthDep = Annotated[None, Depends(_auth_dep)]


async def _hydrate(request: Request, kind: str, registry: Any) -> None:
    store: JobStore | None = getattr(request.app.state, "job_store", None)
    if store is None:
        return
    for stored in await store.list_jobs(kind):
        if registry.get(stored.job_id) is None and stored.payload is not None:
            registry.restore(stored)


def _eval_summary(entry: JobEntry) -> dict[str, Any]:
    org_id = None
    if entry.payload and entry.payload.agent_config:
        org_id = entry.payload.agent_config.organization_id
    return {
        "job_id": entry.run_id,
        "status": entry.status,
        "progress": entry.progress,
        "message": entry.message,
        "scenario_name": entry.scenario_name,
        "organization_id": org_id,
        "started_at": entry.started_at.isoformat(),
        "completed_at": entry.completed_at.isoformat() if entry.completed_at else None,
        "error_message": entry.error_message,
        "trace_event_count": len(entry.trace_events),
        "has_results": entry.results is not None,
        "result_count": len(entry.results.results) if entry.results else 0,
    }


def _eval_detail(entry: JobEntry) -> dict[str, Any]:
    detail = _eval_summary(entry)
    detail["payload"] = (
        redact_secrets(entry.payload.model_dump(mode="json")) if entry.payload else None
    )
    if entry.results:
        detail["summary"] = entry.results.summary
        detail["results_preview"] = [row.model_dump() for row in entry.results.results[:5]]
        detail["results_total"] = len(entry.results.results)
    detail["trace_preview"] = [event.model_dump() for event in entry.trace_events[:20]]
    detail["trace_total"] = len(entry.trace_events)
    return detail


def _synthesis_summary(entry: SynthesisJobEntry) -> dict[str, Any]:
    org_id = entry.request.organization_id if entry.request else None
    mode = entry.request.mode if entry.request else None
    return {
        "job_id": entry.job_id,
        "status": entry.status,
        "progress": entry.progress,
        "message": entry.message,
        "organization_id": org_id,
        "mode": mode,
        "started_at": entry.started_at.isoformat(),
        "completed_at": entry.completed_at.isoformat() if entry.completed_at else None,
        "error_message": entry.error_message,
        "draft_sample_count": len(entry.draft_samples) if entry.draft_samples else 0,
    }


def _synthesis_detail(entry: SynthesisJobEntry) -> dict[str, Any]:
    detail = _synthesis_summary(entry)
    detail["payload"] = (
        redact_secrets(entry.request.model_dump(mode="json")) if entry.request else None
    )
    if entry.draft_samples:
        detail["draft_samples_preview"] = [sample.model_dump() for sample in entry.draft_samples[:5]]
        detail["draft_samples_total"] = len(entry.draft_samples)
    return detail


def _model_matcher_summary(entry: ModelMatcherJobEntry) -> dict[str, Any]:
    return {
        "job_id": entry.job_id,
        "status": entry.status,
        "progress": entry.progress,
        "message": entry.message,
        "organization_id": entry.request.organization_id if entry.request else None,
        "scenario_name": entry.scenario_name,
        "started_at": entry.started_at.isoformat(),
        "completed_at": entry.completed_at.isoformat() if entry.completed_at else None,
        "error_message": entry.error_message,
        "model_count": len(entry.request.models) if entry.request else 0,
        "has_results": entry.outputs is not None,
        "result_count": len(entry.outputs) if entry.outputs else 0,
    }


def _model_matcher_detail(entry: ModelMatcherJobEntry) -> dict[str, Any]:
    detail = _model_matcher_summary(entry)
    detail["payload"] = (
        redact_secrets(entry.request.model_dump(mode="json")) if entry.request else None
    )
    if entry.outputs:
        detail["outputs_preview"] = [row.model_dump(exclude_none=True) for row in entry.outputs[:5]]
        detail["outputs_total"] = len(entry.outputs)
    return detail


@router.get("/overview")
async def get_admin_overview(
    _: AuthDep,
    eval_registry: Annotated[JobRegistry, Depends(_eval_registry)],
    synthesis_registry: Annotated[SynthesisJobRegistry, Depends(_synthesis_registry)],
    model_matcher_registry: Annotated[ModelMatcherJobRegistry, Depends(_model_matcher_registry)],
    request: Request,
) -> dict[str, Any]:
    await _hydrate(request, "eval", eval_registry)
    await _hydrate(request, "synthesis", synthesis_registry)
    await _hydrate(request, "model_matcher", model_matcher_registry)
    eval_jobs = eval_registry.list_all()
    synthesis_jobs = synthesis_registry.list_all()
    model_matcher_jobs = model_matcher_registry.list_all()
    active_eval = sum(1 for job in eval_jobs if job.status in ("queued", "running"))
    active_synthesis = sum(
        1 for job in synthesis_jobs if job.status in ("queued", "parsing", "generating")
    )
    active_model_matcher = sum(
        1 for job in model_matcher_jobs if job.status in ("queued", "running")
    )
    return {
        "eval_jobs_total": len(eval_jobs),
        "eval_jobs_active": active_eval,
        "synthesis_jobs_total": len(synthesis_jobs),
        "synthesis_jobs_active": active_synthesis,
        "model_matcher_jobs_total": len(model_matcher_jobs),
        "model_matcher_jobs_active": active_model_matcher,
        "scenarios": eval_registry.list_scenario_names(),
        "synthesis_mode": request.app.state.settings.synthesis_mode,
        "inference_mode": request.app.state.settings.inference_mode,
    }


@router.get("/jobs/evals")
async def list_eval_jobs(
    _: AuthDep,
    request: Request,
    eval_registry: Annotated[JobRegistry, Depends(_eval_registry)],
) -> dict[str, Any]:
    await _hydrate(request, "eval", eval_registry)
    jobs = eval_registry.list_all()
    return {"jobs": [_eval_summary(entry) for entry in jobs], "total": len(jobs)}


@router.get("/jobs/evals/{job_id}")
async def get_eval_job(
    job_id: str,
    _: AuthDep,
    request: Request,
) -> dict[str, Any]:
    entry = await load_eval(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return _eval_detail(entry)


@router.get("/jobs/synthesis")
async def list_synthesis_jobs(
    _: AuthDep,
    request: Request,
    synthesis_registry: Annotated[SynthesisJobRegistry, Depends(_synthesis_registry)],
) -> dict[str, Any]:
    await _hydrate(request, "synthesis", synthesis_registry)
    jobs = synthesis_registry.list_all()
    return {"jobs": [_synthesis_summary(entry) for entry in jobs], "total": len(jobs)}


@router.get("/jobs/synthesis/{job_id}")
async def get_synthesis_job(
    job_id: str,
    _: AuthDep,
    request: Request,
) -> dict[str, Any]:
    entry = await load_synthesis(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return _synthesis_detail(entry)


@router.get("/jobs/model-matcher")
async def list_model_matcher_jobs(
    _: AuthDep,
    request: Request,
    model_matcher_registry: Annotated[ModelMatcherJobRegistry, Depends(_model_matcher_registry)],
) -> dict[str, Any]:
    await _hydrate(request, "model_matcher", model_matcher_registry)
    jobs = model_matcher_registry.list_all()
    return {"jobs": [_model_matcher_summary(entry) for entry in jobs], "total": len(jobs)}


@router.get("/jobs/model-matcher/{job_id}")
async def get_model_matcher_job(
    job_id: str,
    _: AuthDep,
    request: Request,
) -> dict[str, Any]:
    entry = await load_model_matcher(request.app, job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return _model_matcher_detail(entry)
