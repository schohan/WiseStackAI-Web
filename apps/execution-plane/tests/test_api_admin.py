"""Admin introspection API tests."""

from __future__ import annotations

from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient

from app.config import Settings
from app.jobs.job_store import JobSnapshot
from app.main import create_app
from tests.conftest import AUTH_HEADERS, eval_submit_body


@pytest.mark.asyncio
async def test_admin_overview_empty(client: AsyncClient):
    res = await client.get("/admin/overview", headers=AUTH_HEADERS)
    assert res.status_code == 200
    body = res.json()
    assert body["eval_jobs_total"] == 0
    assert body["synthesis_jobs_total"] == 0
    assert body["quick_compare_jobs_total"] == 0
    assert body["quick_compare_jobs_active"] == 0
    assert body["synthesis_mode"] == "mock"
    assert body["inference_mode"] == "mock"


@pytest.mark.asyncio
async def test_admin_overview_counts_legacy_eval_with_null_max_retries(settings: Settings):
    app = create_app(settings)
    async with app.router.lifespan_context(app):
        now = datetime.now(UTC)
        app.state.job_store.enqueue(
            JobSnapshot(
                job_id="legacy-eval",
                kind="eval",
                status="completed",
                scenario_name="success-fast",
                progress=100,
                message=None,
                error_message=None,
                payload=eval_submit_body("legacy-eval", eval_config={"max_retries": None}),
                result=None,
                trace=None,
                started_at=now,
                completed_at=now,
            )
        )
        await app.state.job_store.drain()
        transport = ASGITransport(app=app, raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            res = await client.get("/admin/overview", headers=AUTH_HEADERS)

        assert res.status_code == 200
        assert res.json()["eval_jobs_total"] == 1
        assert res.json()["eval_jobs_active"] == 0
        assert res.json()["scenarios"] == ["success-fast"]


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
