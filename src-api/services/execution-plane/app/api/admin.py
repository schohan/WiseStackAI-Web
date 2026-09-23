"""Admin introspection API — list in-memory jobs for ops/support."""

from __future__ import annotations

from typing import Annotated, Any

from fastapi import APIRouter, Depends, Header, HTTPException, Request

from app.auth import require_bearer
from app.config import Settings
from app.core.job_registry import JobEntry, JobRegistry
from app.core.synthesis_job_registry import SynthesisJobEntry, SynthesisJobRegistry
from app.core.trial_job_registry import TrialJobEntry, TrialJobRegistry

router = APIRouter(prefix="/admin", tags=["admin"])


def _eval_registry(request: Request) -> JobRegistry:
    return request.app.state.job_registry


def _synthesis_registry(request: Request) -> SynthesisJobRegistry:
    return request.app.state.synthesis_registry


def _trial_registry(request: Request) -> TrialJobRegistry:
    return request.app.state.trial_registry


def _auth_dep(
    request: Request,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    settings: Settings = request.app.state.settings
    require_bearer(authorization, token=settings.internal_service_token)


AuthDep = Annotated[None, Depends(_auth_dep)]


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
    detail["payload"] = entry.payload.model_dump() if entry.payload else None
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
    detail["payload"] = entry.request.model_dump() if entry.request else None
    if entry.draft_samples:
        detail["draft_samples_preview"] = [sample.model_dump() for sample in entry.draft_samples[:5]]
        detail["draft_samples_total"] = len(entry.draft_samples)
    return detail


def _trial_summary(entry: TrialJobEntry) -> dict[str, Any]:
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


def _trial_detail(entry: TrialJobEntry) -> dict[str, Any]:
    detail = _trial_summary(entry)
    detail["payload"] = entry.request.model_dump(exclude_none=True) if entry.request else None
    if entry.outputs:
        detail["outputs_preview"] = [row.model_dump(exclude_none=True) for row in entry.outputs[:5]]
        detail["outputs_total"] = len(entry.outputs)
    return detail


@router.get("/overview")
async def get_admin_overview(
    _: AuthDep,
    eval_registry: Annotated[JobRegistry, Depends(_eval_registry)],
    synthesis_registry: Annotated[SynthesisJobRegistry, Depends(_synthesis_registry)],
    trial_registry: Annotated[TrialJobRegistry, Depends(_trial_registry)],
) -> dict[str, Any]:
    eval_jobs = eval_registry.list_all()
    synthesis_jobs = synthesis_registry.list_all()
    trial_jobs = trial_registry.list_all()
    active_eval = sum(1 for job in eval_jobs if job.status in ("queued", "running"))
    active_synthesis = sum(
        1 for job in synthesis_jobs if job.status in ("queued", "parsing", "generating")
    )
    active_trials = sum(1 for job in trial_jobs if job.status in ("queued", "running"))
    return {
        "eval_jobs_total": len(eval_jobs),
        "eval_jobs_active": active_eval,
        "synthesis_jobs_total": len(synthesis_jobs),
        "synthesis_jobs_active": active_synthesis,
        "trial_jobs_total": len(trial_jobs),
        "trial_jobs_active": active_trials,
        "scenarios": eval_registry.list_scenario_names(),
    }


@router.get("/jobs/evals")
async def list_eval_jobs(
    _: AuthDep,
    eval_registry: Annotated[JobRegistry, Depends(_eval_registry)],
) -> dict[str, Any]:
    jobs = eval_registry.list_all()
    return {"jobs": [_eval_summary(entry) for entry in jobs], "total": len(jobs)}


@router.get("/jobs/evals/{job_id}")
async def get_eval_job(
    job_id: str,
    _: AuthDep,
    eval_registry: Annotated[JobRegistry, Depends(_eval_registry)],
) -> dict[str, Any]:
    entry = eval_registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return _eval_detail(entry)


@router.get("/jobs/synthesis")
async def list_synthesis_jobs(
    _: AuthDep,
    synthesis_registry: Annotated[SynthesisJobRegistry, Depends(_synthesis_registry)],
) -> dict[str, Any]:
    jobs = synthesis_registry.list_all()
    return {"jobs": [_synthesis_summary(entry) for entry in jobs], "total": len(jobs)}


@router.get("/jobs/synthesis/{job_id}")
async def get_synthesis_job(
    job_id: str,
    _: AuthDep,
    synthesis_registry: Annotated[SynthesisJobRegistry, Depends(_synthesis_registry)],
) -> dict[str, Any]:
    entry = synthesis_registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return _synthesis_detail(entry)


@router.get("/jobs/model-matcher")
@router.get("/jobs/trials")
async def list_trial_jobs(
    _: AuthDep,
    trial_registry: Annotated[TrialJobRegistry, Depends(_trial_registry)],
) -> dict[str, Any]:
    jobs = trial_registry.list_all()
    return {"jobs": [_trial_summary(entry) for entry in jobs], "total": len(jobs)}


@router.get("/jobs/model-matcher/{job_id}")
@router.get("/jobs/trials/{job_id}")
async def get_trial_job(
    job_id: str,
    _: AuthDep,
    trial_registry: Annotated[TrialJobRegistry, Depends(_trial_registry)],
) -> dict[str, Any]:
    entry = trial_registry.get(job_id)
    if not entry:
        raise HTTPException(status_code=404, detail={"job_id": job_id, "error": "not_found"})
    return _trial_detail(entry)
