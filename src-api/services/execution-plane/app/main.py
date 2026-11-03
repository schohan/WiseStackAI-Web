"""FastAPI application factory."""

from __future__ import annotations

import asyncio
import logging
import os
import socket
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI

from app import __version__
from app.api import admin, evals, health, model_matcher, synthesis
from app.config import Settings, get_settings, live_secrets_required
from app.core.callback_outbox import CallbackOutboxWorker
from app.core.control_plane_client import ControlPlaneClient
from app.core.job_launch import resume_persisted_jobs
from app.core.job_registry import JobRegistry
from app.core.job_store import JobStore
from app.core.metrics import RunMetrics
from app.core.model_matcher_job_registry import ModelMatcherJobRegistry
from app.core.synthesis_job_registry import SynthesisJobRegistry


def configure_logging(level: str) -> None:
    numeric_level = getattr(logging, level.upper(), logging.INFO)
    structlog.configure(
        processors=[
            structlog.processors.add_log_level,
            structlog.processors.TimeStamper(fmt="iso"),
            structlog.processors.JSONRenderer(),
        ],
        wrapper_class=structlog.make_filtering_bound_logger(numeric_level),
    )


async def _heartbeat(store: JobStore, stop: asyncio.Event) -> None:
    interval = max(5, store.lease_seconds // 4)
    while True:
        try:
            await asyncio.wait_for(stop.wait(), timeout=interval)
            return
        except TimeoutError:
            await store.heartbeat()


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings: Settings = getattr(app.state, "settings", None) or get_settings()
    app.state.settings = settings
    configure_logging(settings.log_level)
    if live_secrets_required(settings) and not (settings.job_seal_key and settings.job_seal_key.strip()):
        raise RuntimeError("EXEC_JOB_SEAL_KEY is required when live model calls are enabled")
    owner = f"{socket.gethostname()}:{os.getpid()}"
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
    app.state.model_matcher_registry = ModelMatcherJobRegistry(store)
    stop = asyncio.Event()
    heartbeat = asyncio.create_task(_heartbeat(store, stop))
    callback_stop = asyncio.Event()
    callback_worker = CallbackOutboxWorker(
        store=store,
        client=callbacks,
        max_attempts=settings.callback_max_attempts,
        poll_seconds=settings.callback_poll_seconds,
    )
    callback_task = asyncio.create_task(callback_worker.run(callback_stop))
    await resume_persisted_jobs(app)
    structlog.get_logger().info(
        "execution_plane_started",
        version=__version__,
        default_scenario=settings.default_scenario,
        inference_mode=settings.inference_mode,
        synthesis_mode=settings.synthesis_mode,
        callbacks_enabled=callbacks.enabled,
    )
    yield
    stop.set()
    callback_stop.set()
    await heartbeat
    await callback_task
    await store.close()
    app.state.job_registry = None
    app.state.synthesis_registry = None
    app.state.model_matcher_registry = None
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
    app.include_router(model_matcher.router)
    return app


app = create_app()
