"""Mock-mode launch smoke: eval, document synthesis, and a model trial."""

from __future__ import annotations

import asyncio
import time

import pytest
from httpx import AsyncClient

from tests.conftest import AUTH_HEADERS, eval_submit_body


async def _wait(client: AsyncClient, path: str, target: str) -> None:
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        response = await client.get(path, headers=AUTH_HEADERS)
        if response.json().get("status") == target:
            return
        await asyncio.sleep(0.05)
    raise AssertionError(f"timeout waiting for {path} to reach {target}")


@pytest.mark.asyncio
async def test_three_job_families_finish_and_metrics_count_them(client: AsyncClient) -> None:
    eval_id = "smoke_eval"
    synthesis_id = "smoke_synthesis"
    trial_id = "smoke_trial"

    eval_submit = await client.post(
        "/evals/run",
        headers=AUTH_HEADERS,
        json=eval_submit_body(eval_id),
    )
    synthesis_submit = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json={
            "job_id": synthesis_id,
            "organization_id": "org_fixture",
            "mode": "from_documents",
            "provider": "deepeval",
            "documents": [
                {
                    "document_id": "doc_1",
                    "original_name": "notes.txt",
                    "download_url": "https://example.test/notes.txt",
                }
            ],
        },
    )
    trial_submit = await client.post(
        "/quick-compare/run",
        headers=AUTH_HEADERS,
        json={
            "job_id": trial_id,
            "organization_id": "org_fixture",
            "prompt": "Say hello.",
            "models": [{"inference_id": "acme/alpha", "display_name": "Alpha"}],
            "metadata": {"mock_scenario": "success-fast"},
        },
    )
    assert eval_submit.status_code == 202
    assert synthesis_submit.status_code == 202
    assert trial_submit.status_code == 202

    await _wait(client, f"/evals/{eval_id}/status", "completed")
    await _wait(client, f"/synthesis/{synthesis_id}/status", "ready_for_review")
    await _wait(client, f"/quick-compare/{trial_id}/status", "completed")

    synthesis_results = await client.get(f"/synthesis/{synthesis_id}/results", headers=AUTH_HEADERS)
    assert synthesis_results.status_code == 200
    assert synthesis_results.json()["draft_samples"]

    metrics = await client.get("/metrics")
    assert metrics.status_code == 200
    body = metrics.text
    assert "execution_plane_runs_finished_total" in body
    assert 'kind="eval"' in body
    assert 'kind="synthesis"' in body
    assert 'kind="quick_compare"' in body
