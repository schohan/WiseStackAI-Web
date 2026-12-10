"""Synthesis API tests — mirrors test/support/execution-plane/__tests__/synthesis.test.ts."""

from __future__ import annotations

import asyncio
import time

import pytest
from httpx import AsyncClient

from tests.conftest import AUTH_HEADERS, synthesis_body


async def wait_for_synthesis_status(
    client: AsyncClient,
    job_id: str,
    target: str,
    timeout_s: float = 5.0,
) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        response = await client.get(f"/synthesis/{job_id}/status", headers=AUTH_HEADERS)
        body = response.json()
        if body.get("status") == target:
            return
        await asyncio.sleep(0.05)
    raise AssertionError(f"timeout waiting for synthesis status {target}")


@pytest.mark.asyncio
async def test_synthesis_run_and_results(client: AsyncClient) -> None:
    job_id = f"syn_{int(time.time() * 1000)}"
    submit = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json=synthesis_body(job_id),
    )
    assert submit.status_code == 202
    assert submit.json()["scenario"] == "mock"

    await wait_for_synthesis_status(client, job_id, "ready_for_review")

    results = await client.get(f"/synthesis/{job_id}/results", headers=AUTH_HEADERS)
    assert results.status_code == 200
    body = results.json()
    assert len(body["draft_samples"]) == 2
    assert "Water freezes" in body["draft_samples"][0]["input"]


@pytest.mark.asyncio
async def test_synthesis_from_documents(client: AsyncClient) -> None:
    job_id = f"syn_doc_{int(time.time() * 1000)}"
    submit = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json={
            "job_id": job_id,
            "organization_id": "org_fixture",
            "mode": "from_documents",
            "provider": "deepeval",
            "documents": [
                {
                    "document_id": "doc_1",
                    "original_name": "handbook.pdf",
                    "download_url": "https://example.com/handbook.pdf",
                }
            ],
            "options": {"max_goldens_per_context": 1, "include_expected_output": True},
        },
    )
    assert submit.status_code == 202

    await wait_for_synthesis_status(client, job_id, "ready_for_review")

    results = await client.get(f"/synthesis/{job_id}/results", headers=AUTH_HEADERS)
    body = results.json()
    assert len(body["draft_samples"]) == 1
    draft = body["draft_samples"][0]
    assert draft["source_file"] == "handbook.pdf"
    assert draft["question_type"] == "lookup"
    assert draft["answerable"] is True
    assert len(draft["context"]) == 6
    assert len(draft["answer_chunks"]) == 1


@pytest.mark.asyncio
async def test_synthesis_cancel_in_flight(client: AsyncClient) -> None:
    job_id = f"syn_cancel_{int(time.time() * 1000)}"
    await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json=synthesis_body(job_id),
    )

    await wait_for_synthesis_status(client, job_id, "generating", timeout_s=3.0)

    cancel_response = await client.post(f"/synthesis/{job_id}/cancel", headers=AUTH_HEADERS)
    assert cancel_response.status_code == 200
    assert cancel_response.json()["cancelled"] is True

    await wait_for_synthesis_status(client, job_id, "cancelled", timeout_s=3.0)


@pytest.mark.asyncio
async def test_synthesis_status_not_found(client: AsyncClient) -> None:
    response = await client.get("/synthesis/missing_job/status", headers=AUTH_HEADERS)
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_synthesis_rejects_invalid_payload(client: AsyncClient) -> None:
    response = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json={"job_id": "x"},
    )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_draft_criteria_returns_criteria_and_no_samples(client: AsyncClient) -> None:
    job_id = f"syn_crit_{int(time.time() * 1000)}"
    submit = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json={
            "job_id": job_id,
            "organization_id": "org_fixture",
            "mode": "draft_criteria",
            "provider": "deepeval",
            "options": {
                "criteria_description": "Compares at least three vendors. Cites a source for every price.",
                "task_label": "Research or long report",
            },
        },
    )
    assert submit.status_code == 202

    await wait_for_synthesis_status(client, job_id, "ready_for_review")

    body = (await client.get(f"/synthesis/{job_id}/results", headers=AUTH_HEADERS)).json()
    assert body["draft_samples"] == []
    assert body["draft_criteria"][:2] == [
        "Meets this requirement: Compares at least three vendors",
        "Meets this requirement: Cites a source for every price",
    ]


@pytest.mark.asyncio
async def test_draft_criteria_fails_without_a_description(client: AsyncClient) -> None:
    job_id = f"syn_crit_empty_{int(time.time() * 1000)}"
    submit = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json={
            "job_id": job_id,
            "organization_id": "org_fixture",
            "mode": "draft_criteria",
            "provider": "deepeval",
        },
    )
    assert submit.status_code == 202
    await wait_for_synthesis_status(client, job_id, "failed")
