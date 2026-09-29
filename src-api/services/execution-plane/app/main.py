"""FastAPI application factory."""

from __future__ import annotations

import logging
from contextlib import asynccontextmanager

import structlog
from fastapi import FastAPI

from app import __version__
from app.api import admin, evals, health, model_matcher, synthesis
from app.config import Settings, get_settings
from app.core.job_registry import JobRegistry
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


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings: Settings = getattr(app.state, "settings", None) or get_settings()
    app.state.settings = settings
    configure_logging(settings.log_level)
    app.state.job_registry = JobRegistry()
    app.state.synthesis_registry = SynthesisJobRegistry()
    app.state.model_matcher_registry = ModelMatcherJobRegistry()
    structlog.get_logger().info(
        "execution_plane_started",
        version=__version__,
        default_scenario=settings.default_scenario,
    )
    yield
    app.state.job_registry = None
    app.state.synthesis_registry = None
    app.state.model_matcher_registry = None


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
