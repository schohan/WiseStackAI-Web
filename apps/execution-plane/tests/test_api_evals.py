"""Eval API tests — mirrors test/support/execution-plane/__tests__/server.test.ts."""

from __future__ import annotations

import asyncio
import time

import pytest
from httpx import AsyncClient

from tests.conftest import AUTH_HEADERS, eval_submit_body, runtime_submit_body


async def wait_for_status(
    client: AsyncClient,
    job_id: str,
    target: str,
    timeout_s: float = 5.0,
) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        response = await client.get(f"/evals/{job_id}/status", headers=AUTH_HEADERS)
        body = response.json()
        if body.get("status") == target:
            return
        await asyncio.sleep(0.05)
    raise AssertionError(f"timeout waiting for status {target}")


@pytest.mark.asyncio
async def test_healthz_without_auth(client: AsyncClient) -> None:
    response = await client.get("/healthz")
    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "ok"
    assert body["scenarios"] >= 1


@pytest.mark.asyncio
async def test_readyz_without_auth(client: AsyncClient) -> None:
    response = await client.get("/readyz")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


@pytest.mark.asyncio
async def test_readyz_fails_when_job_store_ping_fails(client: AsyncClient) -> None:
    store = client._transport.app.state.job_store  # type: ignore[attr-defined]

    async def fail_ping() -> None:
        raise ConnectionError("job database unavailable")

    store.ping = fail_ping
    response = await client.get("/readyz")
    assert response.status_code == 503
    assert response.json()["status"] == "unavailable"


@pytest.mark.asyncio
async def test_eval_run_rejects_invalid_bearer(client: AsyncClient) -> None:
    response = await client.post(
        "/evals/run",
        headers={"authorization": "Bearer wrong-token", "content-type": "application/json"},
        json=eval_submit_body("job_bad_auth"),
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_eval_run_rejects_missing_bearer(client: AsyncClient) -> None:
    response = await client.post(
        "/evals/run",
        headers={"content-type": "application/json"},
        json={},
    )
    assert response.status_code == 401


@pytest.mark.asyncio
async def test_eval_run_rejects_invalid_payload(client: AsyncClient) -> None:
    response = await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json={"run_id": "x"},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_eval_run_status_and_results(client: AsyncClient) -> None:
    job_id = "job_test_001"
    response = await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=eval_submit_body(job_id),
    )
    assert response.status_code == 202
    accepted = response.json()
    assert accepted["job_id"] == job_id
    assert accepted["status"] == "queued"

    await wait_for_status(client, job_id, "completed")

    status_response = await client.get(f"/evals/{job_id}/status", headers=AUTH_HEADERS)
    assert status_response.status_code == 200
    status_body = status_response.json()
    assert status_body["status"] == "completed"
    assert status_body["progress"] == 1
    assert isinstance(status_body["completed_at"], str)
    assert "error_message" not in status_body

    results_response = await client.get(f"/evals/{job_id}/results", headers=AUTH_HEADERS)
    assert results_response.status_code == 200
    results_body = results_response.json()
    assert len(results_body["results"]) > 0
    assert len(results_body["summary"]["model_results"]) == 2


@pytest.mark.asyncio
async def test_eval_success_realistic_not_immediate(client: AsyncClient) -> None:
    job_id = "job_test_realistic"
    response = await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=eval_submit_body(
            job_id,
            eval_config={
                "metrics": ["accuracy"],
                "metadata": {"mock_scenario": "success-realistic"},
            },
        ),
    )
    assert response.status_code == 202

    await asyncio.sleep(0.3)

    status_response = await client.get(f"/evals/{job_id}/status", headers=AUTH_HEADERS)
    status_body = status_response.json()
    assert status_body["status"] in ("queued", "running")
    assert status_body["status"] != "completed"
    assert "completed_at" not in status_body
    assert "error_message" not in status_body
    assert status_body.get("message") is None or isinstance(status_body["message"], str)

    results_response = await client.get(f"/evals/{job_id}/results", headers=AUTH_HEADERS)
    assert results_response.status_code == 409


@pytest.mark.asyncio
async def test_eval_status_not_found(client: AsyncClient) -> None:
    response = await client.get("/evals/missing_job/status", headers=AUTH_HEADERS)
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_eval_fail_run_scenario(client: AsyncClient) -> None:
    job_id = "job_test_fail"
    await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=eval_submit_body(
            job_id,
            eval_config={"metrics": ["accuracy"], "metadata": {"mock_scenario": "fail-run"}},
        ),
    )
    await wait_for_status(client, job_id, "failed")

    status_response = await client.get(f"/evals/{job_id}/status", headers=AUTH_HEADERS)
    status_body = status_response.json()
    assert status_body["status"] == "failed"
    assert status_body["error_message"] == "mock_execution_failed"


@pytest.mark.asyncio
async def test_eval_runtime_multi_model_results(client: AsyncClient) -> None:
    job_id = "job_runtime_multi"
    response = await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=runtime_submit_body(job_id, sample_count=5, model_count=3),
    )
    assert response.status_code == 202
    accepted = response.json()
    assert accepted["job_id"] == job_id
    assert accepted["mode"] == "runtime"
    assert "scenario" not in accepted

    await wait_for_status(client, job_id, "completed", timeout_s=10.0)

    status_response = await client.get(f"/evals/{job_id}/status", headers=AUTH_HEADERS)
    status_body = status_response.json()
    assert status_body["status"] == "completed"
    assert status_body.get("trace_event_count", 0) >= 5

    results_response = await client.get(f"/evals/{job_id}/results", headers=AUTH_HEADERS)
    results_body = results_response.json()
    assert len(results_body["results"]) == 15  # 5 samples × 3 models
    assert len(results_body["summary"]["model_results"]) == 3
    for row in results_body["results"]:
        assert "tool_accuracy" in row["scores"]
        assert row["metadata"]["latency_ms"] > 0


@pytest.mark.asyncio
async def test_eval_runtime_scores_the_curated_embeddings_sample(client: AsyncClient) -> None:
    """The control plane's EMBEDDINGS_SEARCH sample runs end to end through the runtime with mock embeddings."""
    import json
    from pathlib import Path

    sample_path = (
        Path(__file__).resolve().parents[2]
        / "control-plane/src/lib/features/golden-datasets/workflows/datasets/sample-catalog/samples/EMBEDDINGS_SEARCH.json"
    )
    samples = json.loads(sample_path.read_text())
    job_id = "job_runtime_embeddings"
    body = runtime_submit_body(job_id, sample_count=1, model_count=2)
    body["dataset"] = {"samples": samples}
    body["eval_config"] = {"metrics": ["recall_at_5", "mrr", "ndcg_at_5"]}
    response = await client.post("/evals/run", headers=AUTH_HEADERS, json=body)
    assert response.status_code == 202
    assert response.json()["mode"] == "runtime"

    await wait_for_status(client, job_id, "completed", timeout_s=10.0)

    results_body = (await client.get(f"/evals/{job_id}/results", headers=AUTH_HEADERS)).json()
    assert len(results_body["results"]) == 24  # 12 queries x 2 models
    for row in results_body["results"]:
        assert set(row["scores"]) == {"recall_at_5", "mrr", "ndcg_at_5"}
        assert row["evaluator_evidence"]["relevant_ids"]
        assert len(json.loads(row["actual_output"])) == 8
    summaries = results_body["summary"]["model_results"]
    assert sorted(summary["rank"] for summary in summaries) == [1, 2]
    assert all(0 < summary["scores"]["ndcg_at_5"] <= 1 for summary in summaries)


@pytest.mark.asyncio
async def test_eval_runtime_cancel(client: AsyncClient) -> None:
    job_id = "job_runtime_cancel"
    await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=runtime_submit_body(job_id, sample_count=30, model_count=2),
    )

    await wait_for_status(client, job_id, "running", timeout_s=3.0)

    cancel_response = await client.post(f"/evals/{job_id}/cancel", headers=AUTH_HEADERS)
    assert cancel_response.status_code == 200

    await wait_for_status(client, job_id, "cancelled", timeout_s=3.0)


@pytest.mark.asyncio
async def test_eval_results_not_ready(client: AsyncClient) -> None:
    job_id = "job_test_pending"
    await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=eval_submit_body(
            job_id,
            eval_config={"metrics": ["accuracy"], "metadata": {"mock_scenario": "success-slow"}},
        ),
    )
    results_response = await client.get(f"/evals/{job_id}/results", headers=AUTH_HEADERS)
    assert results_response.status_code == 409


@pytest.mark.asyncio
async def test_eval_cancel_in_flight(client: AsyncClient) -> None:
    job_id = "job_test_cancel"
    await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=eval_submit_body(
            job_id,
            eval_config={
                "metrics": ["accuracy"],
                "metadata": {"mock_scenario": "cancel-while-running"},
            },
        ),
    )

    await wait_for_status(client, job_id, "running", timeout_s=3.0)

    cancel_response = await client.post(f"/evals/{job_id}/cancel", headers=AUTH_HEADERS)
    assert cancel_response.status_code == 200

    await wait_for_status(client, job_id, "cancelled", timeout_s=3.0)
