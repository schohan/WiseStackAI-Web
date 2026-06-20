"""Health and readiness probes."""

from __future__ import annotations

from fastapi import APIRouter

from app.core.scenarios import list_scenarios

router = APIRouter(tags=["health"])


@router.get("/healthz")
async def healthz() -> dict[str, object]:
    return {"status": "ok", "scenarios": len(list_scenarios())}


@router.get("/readyz")
async def readyz() -> dict[str, str]:
    return {"status": "ok"}
