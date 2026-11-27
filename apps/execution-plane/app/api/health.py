"""Health and readiness probes."""

from __future__ import annotations

import structlog
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from app.jobs.evaluations.metrics import RunMetrics
from app.jobs.evaluations.scenarios import list_scenarios
from app.jobs.job_store import JobStore

router = APIRouter(tags=["health"])
logger = structlog.get_logger()


@router.get("/healthz")
async def healthz() -> dict[str, object]:
    return {"status": "ok", "scenarios": len(list_scenarios())}


@router.get("/readyz", response_model=None)
async def readyz(request: Request) -> JSONResponse:
    store: JobStore | None = getattr(request.app.state, "job_store", None)
    if store is None:
        return JSONResponse({"status": "unavailable"}, status_code=503)
    try:
        await store.ping()
    except Exception as err:  # noqa: BLE001
        logger.warning("readyz job store ping failed", err=str(err))
        return JSONResponse({"status": "unavailable"}, status_code=503)
    return JSONResponse({"status": "ok"})


@router.get("/metrics")
async def metrics(request: Request) -> Response:
    collected: RunMetrics | None = getattr(request.app.state, "metrics", None)
    body = collected.render() if collected is not None else ""
    return Response(body, media_type="text/plain; version=0.0.4; charset=utf-8")
