"""Admin introspection API tests."""

from __future__ import annotations

import pytest
from httpx import AsyncClient

from tests.conftest import AUTH_HEADERS, eval_submit_body


@pytest.mark.asyncio
async def test_admin_overview_empty(client: AsyncClient):
    res = await client.get("/admin/overview", headers=AUTH_HEADERS)
    assert res.status_code == 200
    body = res.json()
    assert body["eval_jobs_total"] == 0
    assert body["synthesis_jobs_total"] == 0
    assert body["model_matcher_jobs_total"] == 0
    assert body["model_matcher_jobs_active"] == 0
    assert body["synthesis_mode"] == "mock"
    assert body["inference_mode"] == "mock"


@pytest.mark.asyncio
async def test_admin_requires_auth(client: AsyncClient):
    res = await client.get("/admin/overview")
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_admin_lists_eval_job_after_submit(client: AsyncClient):
    payload = eval_submit_body("admin-test-run")
    submit = await client.post("/evals/run", json=payload, headers=AUTH_HEADERS)
    assert submit.status_code == 202

    listing = await client.get("/admin/jobs/evals", headers=AUTH_HEADERS)
    assert listing.status_code == 200
    jobs = listing.json()["jobs"]
    assert any(j["job_id"] == "admin-test-run" for j in jobs)

    detail = await client.get("/admin/jobs/evals/admin-test-run", headers=AUTH_HEADERS)
    assert detail.status_code == 200
    assert detail.json()["payload"]["run_id"] == "admin-test-run"
