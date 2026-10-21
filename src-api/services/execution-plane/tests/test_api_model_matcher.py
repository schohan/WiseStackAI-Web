"""Model Matcher API tests."""

from __future__ import annotations

import asyncio
import time

from datetime import UTC, datetime

import pytest
from httpx import ASGITransport, AsyncClient

from app.api.model_matcher import model_matcher_status_body
from app.config import Settings
from app.core.model_matcher_job_registry import ModelMatcherJobRegistry
from app.core.model_matcher_live_runner import failed_models_message, run_live_model_matcher
from app.core.openrouter_chat import OpenRouterChatError
from app.core.schemas import ModelMatcherRunOutput, ModelMatcherRunRequest
from app.main import create_app
from tests.conftest import AUTH_HEADERS, model_matcher_body


async def wait_for_model_matcher_status(
    client: AsyncClient,
    job_id: str,
    target: str,
    timeout_s: float = 5.0,
) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        response = await client.get(f"/model-matcher/{job_id}/status", headers=AUTH_HEADERS)
        body = response.json()
        if body.get("status") == target:
            return
        await asyncio.sleep(0.04)
    raise AssertionError(f"timeout waiting for model matcher status {target}")


def test_model_matcher_status_omits_unset_fields() -> None:
    started = datetime(2026, 10, 21, 16, 11, 16, tzinfo=UTC)
    entry = ModelMatcherJobRegistry().register(
        job_id="job-1",
        status="queued",
        started_at=started,
    )
    assert model_matcher_status_body(entry) == {
        "job_id": "job-1",
        "status": "queued",
        "progress": 0.0,
        "started_at": started.isoformat(),
    }


@pytest.mark.asyncio
async def test_model_matcher_status_response_has_no_nulls(client: AsyncClient) -> None:
    job_id = f"match_status_{int(time.time() * 1000)}"
    submit = await client.post(
        "/model-matcher/run", headers=AUTH_HEADERS, json=model_matcher_body(job_id)
    )
    assert submit.status_code == 202
    status = await client.get(f"/model-matcher/{job_id}/status", headers=AUTH_HEADERS)
    assert status.status_code == 200
    body = status.json()
    assert None not in body.values()
    assert body["job_id"] == job_id
    assert body["status"] in {"queued", "running", "completed"}


@pytest.mark.asyncio
async def test_model_matcher_run_and_results(client: AsyncClient) -> None:
    job_id = f"match_{int(time.time() * 1000)}"
    submit = await client.post(
        "/model-matcher/run", headers=AUTH_HEADERS, json=model_matcher_body(job_id)
    )
    assert submit.status_code == 202
    await wait_for_model_matcher_status(client, job_id, "completed")
    results = await client.get(f"/model-matcher/{job_id}/results", headers=AUTH_HEADERS)
    assert results.status_code == 200
    body = results.json()
    assert body["status"] == "completed"
    assert len(body["outputs"]) == 2
    assert "acme/alpha" in body["outputs"][0]["text"]
    usage = body["outputs"][0]["usage"]
    assert usage["prompt_tokens"] > 0
    assert usage["completion_tokens"] > 0
    assert usage["total_tokens"] == usage["prompt_tokens"] + usage["completion_tokens"]
    assert body["outputs"][0]["token_count"] == usage["total_tokens"]


@pytest.mark.asyncio
async def test_model_matcher_rerun_replaces_finished_result(client: AsyncClient) -> None:
    job_id = f"match_rerun_{int(time.time() * 1000)}"
    first = model_matcher_body(job_id)
    submit = await client.post("/model-matcher/run", headers=AUTH_HEADERS, json=first)
    assert submit.status_code == 202
    await wait_for_model_matcher_status(client, job_id, "completed")

    second = model_matcher_body(job_id)
    second["prompt"] = "Describe orbits in one sentence."
    rerun = await client.post("/model-matcher/run", headers=AUTH_HEADERS, json=second)
    assert rerun.status_code == 202
    assert rerun.json()["status"] == "queued"

    await wait_for_model_matcher_status(client, job_id, "completed")
    results = await client.get(f"/model-matcher/{job_id}/results", headers=AUTH_HEADERS)
    texts = [row.get("text", "") for row in results.json()["outputs"]]
    assert texts
    assert all("Describe orbits in one sentence." in text for text in texts)
    assert all("Explain gravity in one sentence." not in text for text in texts)


@pytest.mark.asyncio
async def test_removed_trials_paths_are_not_found(client: AsyncClient) -> None:
    status = await client.get("/trials/missing/status", headers=AUTH_HEADERS)
    assert status.status_code == 404
    listing = await client.get("/admin/jobs/trials", headers=AUTH_HEADERS)
    assert listing.status_code == 404


@pytest.mark.asyncio
async def test_model_matcher_fail_run(client: AsyncClient) -> None:
    job_id = f"match_fail_{int(time.time() * 1000)}"
    await client.post(
        "/model-matcher/run",
        headers=AUTH_HEADERS,
        json=model_matcher_body(job_id, "fail-run"),
    )
    await wait_for_model_matcher_status(client, job_id, "failed")


@pytest.mark.asyncio
async def test_model_matcher_cancel_in_flight(client: AsyncClient) -> None:
    job_id = f"match_cancel_{int(time.time() * 1000)}"
    await client.post(
        "/model-matcher/run",
        headers=AUTH_HEADERS,
        json=model_matcher_body(job_id, "cancel-while-running"),
    )
    cancel = await client.post(f"/model-matcher/{job_id}/cancel", headers=AUTH_HEADERS)
    assert cancel.status_code == 200
    await wait_for_model_matcher_status(client, job_id, "cancelled")


@pytest.mark.asyncio
async def test_model_matcher_admin_list(client: AsyncClient) -> None:
    job_id = f"match_admin_{int(time.time() * 1000)}"
    await client.post("/model-matcher/run", headers=AUTH_HEADERS, json=model_matcher_body(job_id))
    await wait_for_model_matcher_status(client, job_id, "completed")
    listing = await client.get("/admin/jobs/model-matcher", headers=AUTH_HEADERS)
    assert listing.status_code == 200
    body = listing.json()
    assert any(job["job_id"] == job_id for job in body["jobs"])


@pytest.mark.asyncio
async def test_model_matcher_rejects_invalid_payload(client: AsyncClient) -> None:
    response = await client.post("/model-matcher/run", headers=AUTH_HEADERS, json={"job_id": "x"})
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_model_matcher_partial_fail(client: AsyncClient) -> None:
    job_id = f"match_partial_{int(time.time() * 1000)}"
    await client.post(
        "/model-matcher/run",
        headers=AUTH_HEADERS,
        json=model_matcher_body(job_id, "partial-fail"),
    )
    await wait_for_model_matcher_status(client, job_id, "completed")
    results = await client.get(f"/model-matcher/{job_id}/results", headers=AUTH_HEADERS)
    body = results.json()
    assert body["error_message"] == "1 of 2 models failed"
    assert "acme/alpha" in body["outputs"][0]["text"]
    assert body["outputs"][1]["error"] == "Mock model failure"


@pytest.mark.asyncio
async def test_model_matcher_all_fail(client: AsyncClient) -> None:
    job_id = f"match_all_fail_{int(time.time() * 1000)}"
    await client.post(
        "/model-matcher/run",
        headers=AUTH_HEADERS,
        json=model_matcher_body(job_id, "all-fail"),
    )
    await wait_for_model_matcher_status(client, job_id, "failed")


@pytest.mark.asyncio
async def test_model_matcher_live_openrouter_when_flag_enabled(tmp_path) -> None:
    settings = Settings(
        internal_service_token="test-token",
        default_scenario="success-fast",
        log_level="WARNING",
        feature_openrouter_model_matcher=True,
        openrouter_api_key="sk-test",
        job_seal_key="test-seal",
        job_database_url=f"sqlite+aiosqlite:///{tmp_path}/jobs.db",
    )
    app = create_app(settings)
    app.state.settings = settings

    async def fake_chat(inference_id: str, prompt: str, context: str | None) -> ModelMatcherRunOutput:
        del prompt, context
        return ModelMatcherRunOutput(inference_id=inference_id, text=f"Live {inference_id}", token_count=7)

    from app.core import job_launch

    original = job_launch.create_openrouter_chat_fn
    job_launch.create_openrouter_chat_fn = lambda _settings, _abort, **_kwargs: fake_chat
    try:
        async with app.router.lifespan_context(app):
            transport = ASGITransport(app=app)
            async with AsyncClient(transport=transport, base_url="http://test") as client:
                job_id = f"match_live_{int(time.time() * 1000)}"
                body = model_matcher_body(job_id)
                del body["metadata"]
                submit = await client.post("/model-matcher/run", headers=AUTH_HEADERS, json=body)
                assert submit.status_code == 202
                assert submit.json()["scenario"] == "openrouter"
                await wait_for_model_matcher_status(client, job_id, "completed")
                results = await client.get(f"/model-matcher/{job_id}/results", headers=AUTH_HEADERS)
                assert results.json()["outputs"][0]["text"] == "Live acme/alpha"
    finally:
        job_launch.create_openrouter_chat_fn = original


@pytest.mark.asyncio
async def test_live_runner_partial_and_all_fail() -> None:
    registry = ModelMatcherJobRegistry()
    payload = ModelMatcherRunRequest.model_validate(model_matcher_body("job_live"))
    registry.register(
        job_id="job_live",
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
    )

    async def mixed(inference_id: str, prompt: str, context: str | None) -> ModelMatcherRunOutput:
        del prompt, context
        if inference_id.endswith("beta"):
            raise OpenRouterChatError("Rate limited", 429)
        return ModelMatcherRunOutput(inference_id=inference_id, text="ok")

    await run_live_model_matcher(
        payload=payload,
        registry=registry,
        abort_event=asyncio.Event(),
        chat=mixed,
    )
    entry = registry.get("job_live")
    assert entry is not None
    assert entry.status == "completed"
    assert entry.error_message == failed_models_message(1, 2)

    registry.register(
        job_id="job_all",
        status="queued",
        started_at=datetime.now(UTC),
    )

    async def boom(inference_id: str, prompt: str, context: str | None) -> ModelMatcherRunOutput:
        del inference_id, prompt, context
        raise OpenRouterChatError("down", 503)

    payload_all = payload.model_copy(update={"job_id": "job_all"})
    await run_live_model_matcher(
        payload=payload_all,
        registry=registry,
        abort_event=asyncio.Event(),
        chat=boom,
    )
    failed = registry.get("job_all")
    assert failed is not None
    assert failed.status == "failed"
