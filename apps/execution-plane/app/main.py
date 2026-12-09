"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import os
import socket
from contextlib import asynccontextmanager
from uuid import uuid4

import structlog
from fastapi import FastAPI
from pymongo.errors import PyMongoError

from app import __version__
from app.api import admin, evals, health, quick_compare, synthesis
from app.callbacks.callback_outbox import CallbackOutboxWorker
from app.callbacks.control_plane_client import ControlPlaneClient
from app.config import Settings, get_settings, live_secrets_required, llm_override_active
from app.jobs.benchmarks.job_registry import JobRegistry
from app.jobs.benchmarks.metrics import RunMetrics
from app.jobs.job_launch import resume_persisted_jobs
from app.jobs.job_store import JobStore
from app.jobs.quick_compare.quick_compare_job_registry import QuickCompareJobRegistry
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
from app.observability.logging_setup import active_log_fields, configure_logging, shutdown_logging


async def _heartbeat(app: FastAPI, store: JobStore, stop: asyncio.Event) -> None:
    interval = store.lease_seconds / 4
    while True:
        try:
            await asyncio.wait_for(stop.wait(), timeout=interval)
            return
        except TimeoutError:
            try:
                await store.heartbeat()
                await resume_persisted_jobs(app)
            except PyMongoError as err:
                structlog.get_logger().warning(
                    "job lease maintenance failed", error_type=type(err).__name__
                )


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings: Settings = getattr(app.state, "settings", None) or get_settings()
    app.state.settings = settings
    configure_logging(settings)
    if live_secrets_required(settings) and not (
        settings.job_seal_key and settings.job_seal_key.strip()
    ):
        raise RuntimeError("EXEC_JOB_SEAL_KEY is required when live model calls are enabled")
    if llm_override_active(settings):
        structlog.get_logger().warning(
            "llm_override_active",
            message="TEST SETTING: every LLM call goes to EXEC_LLM_OVERRIDE_URL, not the catalog providers",
            url=settings.llm_override_url,
        )
    owner = f"{socket.gethostname()}:{os.getpid()}:{uuid4().hex}"
    metrics = RunMetrics()
    store = JobStore(
        settings.job_database_url,
        seal_key=settings.job_seal_key,
        owner=owner,
        lease_seconds=settings.job_lease_seconds,
        metrics=metrics,
    )
    await store.setup()
    callbacks = ControlPlaneClient(settings.control_plane_url, settings.internal_service_token)
    app.state.metrics = metrics
    app.state.job_store = store
    app.state.worker_id = owner
    app.state.job_registry = JobRegistry(store, callbacks=callbacks)
    app.state.synthesis_registry = SynthesisJobRegistry(store)
    app.state.quick_compare_registry = QuickCompareJobRegistry(store, callbacks=callbacks)
    stop = asyncio.Event()
    callback_worker = CallbackOutboxWorker(
        store=store,
        client=callbacks,
        max_attempts=settings.callback_max_attempts,
        poll_seconds=settings.callback_poll_seconds,
    )
    background_tasks = []
    try:
        await resume_persisted_jobs(app)
        background_tasks = [
            asyncio.create_task(_heartbeat(app, store, stop)),
            asyncio.create_task(callback_worker.run(stop)),
        ]
        structlog.get_logger().info(
            "execution_plane_started",
            version=__version__,
            default_scenario=settings.default_scenario,
            inference_mode=settings.inference_mode,
            synthesis_mode=settings.synthesis_mode,
            llm_override_url=settings.llm_override_url,
            callbacks_enabled=callbacks.enabled,
            **active_log_fields(settings),
        )
        yield
    finally:
        stop.set()
        try:
            await asyncio.gather(*background_tasks)
        finally:
            try:
                await store.close()
            finally:
                shutdown_logging()
                app.state.job_registry = None
                app.state.synthesis_registry = None
                app.state.quick_compare_registry = None
                app.state.job_store = None


def create_app(settings: Settings | None = None) -> FastAPI:
    app = FastAPI(
        title="WiseStackAI Execution Plane",
        version=__version__,
        lifespan=lifespan,
    )
    if settings is not None:
        app.state.settings = settings

    app.include_router(health.router)
    app.include_router(admin.router)
    app.include_router(evals.router)
    app.include_router(synthesis.router)
    app.include_router(quick_compare.router)
    return app


app = create_app()
