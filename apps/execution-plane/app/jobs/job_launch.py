"""Start and resume eval, synthesis, and quick-compare jobs."""

from __future__ import annotations

import asyncio
from typing import Any

import structlog
from fastapi import FastAPI

from app.config import Settings
from app.jobs.benchmarks.benchmark_runtime import BenchmarkRuntime
from app.jobs.benchmarks.job_registry import JobEntry, JobRegistry
from app.jobs.benchmarks.scenarios import get_scenario
from app.jobs.job_store import TERMINAL_STATUSES, JobStore, StoredJob
from app.jobs.quick_compare.quick_compare_job_registry import (
    QuickCompareJobEntry,
    QuickCompareJobRegistry,
)
from app.jobs.quick_compare.quick_compare_live_runner import (
    create_openrouter_chat_fn,
    run_live_quick_compare,
)
from app.jobs.quick_compare.quick_compare_runner import run_mock_quick_compare
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobEntry, SynthesisJobRegistry
from app.jobs.synthesis.synthesis_live_runner import run_live_synthesis
from app.jobs.synthesis.synthesis_runner import run_mock_synthesis
from app.observability.workflow_log import sample_count, workflow_scope
from app.providers.inference_client import MockInferenceClient, ProviderInferenceClient

logger = structlog.get_logger()


def task_running(entry: Any) -> bool:
    task = getattr(entry, "task", None)
    return task is not None and not task.done()


async def load_eval(app: FastAPI, job_id: str) -> JobEntry | None:
    registry: JobRegistry = app.state.job_registry
    found = registry.get(job_id)
    if found:
        return found
    store: JobStore | None = getattr(app.state, "job_store", None)
    if store is None:
        return None
    stored = await store.get_job(job_id)
    if stored is None or stored.kind != "eval" or stored.payload is None:
        return None
    return registry.restore(stored)


async def load_synthesis(app: FastAPI, job_id: str) -> SynthesisJobEntry | None:
    registry: SynthesisJobRegistry = app.state.synthesis_registry
    found = registry.get(job_id)
    if found:
        return found
    store: JobStore | None = getattr(app.state, "job_store", None)
    if store is None:
        return None
    stored = await store.get_job(job_id)
    if stored is None or stored.kind != "synthesis" or stored.payload is None:
        return None
    return registry.restore(stored)


async def load_quick_compare(app: FastAPI, job_id: str) -> QuickCompareJobEntry | None:
    registry: QuickCompareJobRegistry = app.state.quick_compare_registry
    found = registry.get(job_id)
    if found:
        return found
    store: JobStore | None = getattr(app.state, "job_store", None)
    if store is None:
        return None
    stored = await store.get_job(job_id)
    if stored is None or stored.kind != "quick_compare" or stored.payload is None:
        return None
    return registry.restore(stored)


def schedule_eval(app: FastAPI, entry: JobEntry) -> None:
    if entry.payload is None or task_running(entry):
        return
    registry: JobRegistry = app.state.job_registry
    store: JobStore = app.state.job_store
    settings: Settings = app.state.settings
    payload = entry.payload

    async def run_job() -> None:
        with workflow_scope(
            workflow="benchmark",
            run_id=payload.run_id,
            job_id=payload.run_id,
            org_id=payload.agent_config.organization_id,
        ):
            logger.info(
                "workflow_started",
                phase="run",
                scenario=entry.scenario_name,
                model_count=len(payload.model_ids),
                sample_count=sample_count(payload.dataset),
            )
            try:
                if entry.scenario_name != "runtime":
                    scenario = get_scenario(entry.scenario_name)
                    if scenario is None:
                        registry.set_status(
                            entry.run_id,
                            "failed",
                            error_message="unknown_scenario",
                            message="Unknown mock scenario",
                        )
                        return
                    await scenario(
                        {
                            "payload": payload,
                            "registry": registry,
                            "abort_event": entry.abort_event,
                        }
                    )
                else:
                    if settings.inference_mode == "live":
                        inference = ProviderInferenceClient(
                            settings,
                            inference_settings=payload.agent_config.inference_settings,
                        )
                    elif settings.inference_mode == "mock":
                        inference = MockInferenceClient(run_id=payload.run_id)
                    else:
                        raise RuntimeError(
                            f"unsupported inference adapter: {settings.inference_mode}"
                        )
                    retries = (
                        payload.eval_config.max_retries if payload.eval_config is not None else None
                    )
                    max_attempts = (
                        max(1, retries + 1)
                        if retries is not None
                        else max(1, settings.unit_max_attempts)
                    )
                    runtime = BenchmarkRuntime(
                        payload=payload,
                        registry=registry,
                        abort_event=entry.abort_event,
                        max_concurrent_records=settings.max_concurrent_records_per_run,
                        inference=inference,
                        store=store,
                        max_attempts=max_attempts,
                        max_agent_steps=settings.agent_max_steps,
                    )
                    await runtime.run()
            except Exception as err:  # noqa: BLE001
                logger.error("eval job failed", err=str(err))
            finally:
                logger.info("workflow_finished", phase="run", status=entry.status)
                await store.drain()

    registry.attach_task(entry.run_id, asyncio.create_task(run_job()))


def schedule_synthesis(app: FastAPI, entry: SynthesisJobEntry) -> None:
    if entry.request is None or task_running(entry):
        return
    registry: SynthesisJobRegistry = app.state.synthesis_registry
    store: JobStore = app.state.job_store
    settings: Settings = app.state.settings
    payload = entry.request

    async def run_job() -> None:
        inference_id = payload.model.inference_id if payload.model is not None else None
        with workflow_scope(
            workflow="synthesis",
            job_id=payload.job_id,
            org_id=payload.organization_id,
        ):
            logger.info(
                "workflow_started",
                phase="run",
                scenario=entry.scenario_name,
                mode=payload.mode,
                inference_id=inference_id,
            )
            try:
                if entry.scenario_name == "live":
                    await run_live_synthesis(
                        payload=payload,
                        registry=registry,
                        abort_event=entry.abort_event,
                        settings=settings,
                        store=store,
                        max_attempts=settings.unit_max_attempts,
                    )
                else:
                    await run_mock_synthesis(
                        payload=payload,
                        registry=registry,
                        abort_event=entry.abort_event,
                    )
            except Exception as err:  # noqa: BLE001
                logger.error("synthesis runner failed", err=str(err))
            finally:
                logger.info("workflow_finished", phase="run", status=entry.status)
                await store.drain()

    registry.attach_task(entry.job_id, asyncio.create_task(run_job()))


def schedule_quick_compare(app: FastAPI, entry: QuickCompareJobEntry) -> None:
    if entry.request is None or task_running(entry):
        return
    registry: QuickCompareJobRegistry = app.state.quick_compare_registry
    store: JobStore = app.state.job_store
    settings: Settings = app.state.settings
    payload = entry.request
    scenario_name = entry.scenario_name or settings.default_scenario

    async def run_job() -> None:
        with workflow_scope(
            workflow="quick_compare",
            job_id=payload.job_id,
            org_id=payload.organization_id,
        ):
            logger.info(
                "workflow_started",
                phase="run",
                scenario=scenario_name,
                model_count=len(payload.models),
                model_ids=[model.inference_id for model in payload.models],
                prompt_chars=len(payload.prompt),
            )
            try:
                if scenario_name == "openrouter":
                    await run_live_quick_compare(
                        payload=payload,
                        registry=registry,
                        abort_event=entry.abort_event,
                        chat=create_openrouter_chat_fn(
                            settings,
                            entry.abort_event,
                            models=payload.models,
                            attachments=payload.attachments,
                        ),
                        max_attempts=settings.unit_max_attempts,
                    )
                else:
                    await run_mock_quick_compare(
                        payload=payload,
                        registry=registry,
                        abort_event=entry.abort_event,
                        scenario_name=scenario_name,
                    )
            except asyncio.CancelledError:
                from datetime import UTC, datetime

                registry.set_status(payload.job_id, "cancelled", completed_at=datetime.now(UTC))
                logger.info("workflow_cancelled", phase="run")
            except Exception as err:  # noqa: BLE001
                from datetime import UTC, datetime

                logger.error("Quick Compare runner failed", err=str(err))
                registry.set_status(
                    payload.job_id,
                    "failed",
                    completed_at=datetime.now(UTC),
                    error_message=str(err),
                )
            finally:
                logger.info("workflow_finished", phase="run", status=entry.status)
                await store.drain()

    registry.attach_task(entry.job_id, asyncio.create_task(run_job()))


async def resume_persisted_jobs(app: FastAPI) -> None:
    store: JobStore | None = getattr(app.state, "job_store", None)
    if store is None:
        return
    stuck = await store.report_stuck_jobs()
    for job in stuck:
        logger.warning(
            "stuck_job_reconciled",
            job_id=job.job_id,
            kind=job.kind,
            status=job.status,
            lease_expires_at=job.lease_expires_at.isoformat() if job.lease_expires_at else None,
        )
    claimed = await store.claim_resumable()
    for stored in claimed:
        _resume_one(app, stored)
    if claimed:
        logger.info("resumed persisted jobs", count=len(claimed))
    if stuck:
        logger.warning("stuck_job_report", count=len(stuck))


def _resume_one(app: FastAPI, stored: StoredJob) -> None:
    if stored.status in TERMINAL_STATUSES or stored.payload is None:
        return
    if stored.kind == "eval":
        entry = app.state.job_registry.restore(stored)
        schedule_eval(app, entry)
    elif stored.kind == "synthesis":
        entry = app.state.synthesis_registry.restore(stored)
        schedule_synthesis(app, entry)
    elif stored.kind == "quick_compare":
        entry = app.state.quick_compare_registry.restore(stored)
        schedule_quick_compare(app, entry)


def eval_submit_view(entry: JobEntry, *, acknowledge: bool) -> dict[str, object]:
    body: dict[str, object] = {
        "job_id": entry.run_id,
        "status": "queued" if acknowledge else entry.status,
    }
    if entry.scenario_name == "runtime":
        body["mode"] = "runtime"
    else:
        body["scenario"] = entry.scenario_name
    return body
