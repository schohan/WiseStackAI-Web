"""Pre-filling field extraction cases from document images."""

from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient

from app.config import Settings
from app.contracts.schemas import ExtractionField, GoldenSynthesisRequest
from app.jobs.synthesis.field_prefill import mock_fields, parse_fields, prefill_prompt
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
from app.jobs.synthesis.synthesis_live_runner import run_live_synthesis
from app.providers.inference_client import InferenceResponse
from tests.conftest import AUTH_HEADERS

FIELDS = [
    ExtractionField(name="total", type="money"),
    ExtractionField(name="line_items", type="list"),
]
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 16


def _payload(job_id: str, documents: int = 2) -> dict:
    return {
        "job_id": job_id,
        "organization_id": "org_fixture",
        "mode": "from_images",
        "provider": "deepeval",
        "documents": [
            {
                "document_id": f"f{i}",
                "original_name": f"r{i}.png",
                "mime_type": "image/png",
                "download_url": f"https://files.example/{i}",
            }
            for i in range(documents)
        ],
        "options": {
            "field_schema": [field.model_dump() for field in FIELDS],
            "extraction_prompt": "Extract the total and line items from this receipt.",
        },
        "model": {
            "inference_id": "openai/gpt-4o-mini",
            "api_key": "sk-test",
            "adapter": "openrouter",
        },
    }


def test_prompt_lists_each_field_with_its_format() -> None:
    prompt = prefill_prompt("Read the receipt.", FIELDS)
    assert prompt.startswith("Read the receipt.")
    assert "- total: an amount as printed" in prompt
    assert "- line_items: a list" in prompt
    assert "JSON object" in prompt


def test_parse_fields_keeps_schema_keys_and_drops_nulls() -> None:
    reply = 'Sure!\n```json\n{"total": "$4.00", "line_items": null, "store": "x"}\n```'
    assert parse_fields(reply, FIELDS) == {"total": "$4.00"}
    with pytest.raises(ValueError):
        parse_fields("no json here", FIELDS)


def test_mock_fields_are_stable_and_typed() -> None:
    values = mock_fields(FIELDS, "f1")
    assert values == mock_fields(FIELDS, "f1")
    assert values["total"].startswith("$")
    assert len(values["line_items"]) == 2


@pytest.mark.asyncio
async def test_live_prefill_sends_each_image_and_keeps_unreadable_cases() -> None:
    calls: list[dict] = []
    replies = iter(
        [
            '{"total": "$12.50", "line_items": [{"name": "Latte", "price": "5.50"}]}',
            "garbled",
            "garbled",
            "garbled",
        ]
    )

    class _Chat:
        async def complete(self, **kwargs):  # type: ignore[no-untyped-def]
            calls.append(kwargs)
            return InferenceResponse(
                text=next(replies), tool_calls=[], latency_ms=1, token_count=4, cost=0.0
            )

    fetched: list[str] = []

    async def file_fetch(url: str) -> tuple[int, bytes]:
        fetched.append(url)
        return 200, PNG

    payload = GoldenSynthesisRequest.model_validate(_payload("syn_img"))
    registry = SynthesisJobRegistry(None)
    registry.register(
        job_id="syn_img",
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
        scenario_name="live",
    )
    await run_live_synthesis(
        payload=payload,
        registry=registry,
        abort_event=asyncio.Event(),
        settings=Settings(synthesis_mode="live"),
        store=None,
        client=_Chat(),  # type: ignore[arg-type]
        file_fetch=file_fetch,
    )
    entry = registry.get("syn_img")
    assert entry is not None and entry.status == "ready_for_review"
    drafts = entry.draft_samples or []
    assert [d.document_id for d in drafts] == ["f0", "f1"]
    assert drafts[0].extracted_fields == {
        "total": "$12.50",
        "line_items": [{"name": "Latte", "price": "5.50"}],
    }
    # Three unreadable replies: the case is kept with empty fields for the person labelling it.
    assert drafts[1].extracted_fields == {}
    assert drafts[0].input == "Extract the total and line items from this receipt."
    assert fetched == ["https://files.example/0", "https://files.example/1"]
    image_part = calls[0]["attachments"][0]
    assert image_part["type"] == "image_url"
    assert image_part["image_url"]["url"].startswith("data:image/png;base64,")
    assert calls[0]["temperature"] == 0


@pytest.mark.asyncio
async def test_mock_prefill_through_the_api(client: AsyncClient) -> None:
    job_id = f"syn_img_{int(time.time() * 1000)}"
    body = _payload(job_id)
    del body["model"]
    submit = await client.post("/synthesis/run", headers=AUTH_HEADERS, json=body)
    assert submit.status_code == 202
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        status = (await client.get(f"/synthesis/{job_id}/status", headers=AUTH_HEADERS)).json()
        if status.get("status") == "ready_for_review":
            break
        await asyncio.sleep(0.05)
    results = (await client.get(f"/synthesis/{job_id}/results", headers=AUTH_HEADERS)).json()
    drafts = results["draft_samples"]
    assert [d["document_id"] for d in drafts] == ["f0", "f1"]
    assert set(drafts[0]["extracted_fields"]) == {"total", "line_items"}
    assert drafts[0]["expected_output"] == ""
