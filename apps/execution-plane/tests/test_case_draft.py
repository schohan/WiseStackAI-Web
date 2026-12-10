"""Drafting starter cases from one prompt: prompt, parsing, mock and live runners."""

from __future__ import annotations

import asyncio
import json
import time
from datetime import UTC, datetime

import pytest
from httpx import AsyncClient

from app.config import Settings
from app.contracts.schemas import GoldenSynthesisRequest
from app.jobs.synthesis.case_draft import case_prompt, case_request, mock_cases, parse_cases
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
from app.jobs.synthesis.synthesis_live_runner import run_live_synthesis
from app.providers.inference_client import InferenceResponse
from tests.conftest import AUTH_HEADERS
from tests.test_api_synthesis import wait_for_synthesis_status


def _request(**options: object) -> GoldenSynthesisRequest:
    return GoldenSynthesisRequest.model_validate(
        {
            "job_id": "syn_cases",
            "organization_id": "org_fixture",
            "mode": "draft_cases",
            "provider": "deepeval",
            "options": options,
            "model": {
                "inference_id": "openai/gpt-4o-mini",
                "api_key": "sk-test",
                "adapter": "openrouter",
            },
        }
    )


def test_prompt_holds_the_example_context_and_count() -> None:
    prompt = case_prompt("Summarize this ticket", "Ticket #4: refund", "Summarize", 3)
    assert "Summarize this ticket" in prompt
    assert "Ticket #4: refund" in prompt
    assert "Write 3 NEW inputs" in prompt
    assert '{"cases"' in prompt


def test_case_request_defaults_and_caps_the_count() -> None:
    assert case_request(_request(case_prompt="Hi"))[3] == 3
    assert case_request(_request(case_prompt="Hi", case_count=5))[3] == 5
    assert case_request(_request(case_prompt="Hi", case_context="  "))[1] is None


def test_case_request_needs_a_prompt() -> None:
    request = GoldenSynthesisRequest(
        job_id="j", organization_id="o", mode="draft_cases", provider="deepeval"
    )
    with pytest.raises(ValueError, match="prompt"):
        case_request(request)


def test_parse_cases_reads_fenced_json_skips_blanks_and_caps() -> None:
    text = (
        "```json\n"
        + json.dumps(
            {
                "cases": [
                    {"input": "A", "expected": "1"},
                    {"input": " ", "expected": "x"},
                    {"input": "B", "expected": "2"},
                    {"input": "C", "expected": "3"},
                ]
            }
        )
        + "\n```"
    )
    cases = parse_cases(text, 2)
    assert [(c.input, c.expected_output) for c in cases] == [("A", "1"), ("B", "2")]


@pytest.mark.parametrize(
    "text",
    [
        "not json",
        json.dumps({"cases": []}),
        json.dumps({"other": 1}),
        json.dumps({"cases": [{"input": "A"}]}),
    ],
)
def test_parse_cases_rejects_bad_responses(text: str) -> None:
    with pytest.raises(ValueError):
        parse_cases(text, 3)


def test_mock_cases_are_deterministic() -> None:
    assert mock_cases("Ask\nmore", 2) == mock_cases("Ask\nmore", 2)
    assert mock_cases("Ask\nmore", 2)[0].input == "Variation 1 of: Ask"


@pytest.mark.asyncio
async def test_live_draft_retries_a_bad_reply_then_returns_cases() -> None:
    calls: list[dict] = []
    replies = iter(
        [
            "garbled",
            json.dumps(
                {"cases": [{"input": "Q1", "expected": "A1"}, {"input": "Q2", "expected": "A2"}]}
            ),
        ]
    )

    class _Chat:
        async def complete(self, **kwargs):  # type: ignore[no-untyped-def]
            calls.append(kwargs)
            return InferenceResponse(
                text=next(replies), tool_calls=[], latency_ms=1, token_count=4, cost=0.0
            )

    payload = _request(case_prompt="What is 2+2?", case_count=2)
    registry = SynthesisJobRegistry(None)
    registry.register(
        job_id="syn_cases",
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
    )
    entry = registry.get("syn_cases")
    assert entry is not None and entry.status == "ready_for_review"
    assert [(d.input, d.expected_output) for d in entry.draft_samples or []] == [
        ("Q1", "A1"),
        ("Q2", "A2"),
    ]
    assert len(calls) == 2
    assert "What is 2+2?" in calls[0]["prompt"]


@pytest.mark.asyncio
async def test_mock_draft_cases_through_the_api(client: AsyncClient) -> None:
    job_id = f"syn_cases_{int(time.time() * 1000)}"
    submit = await client.post(
        "/synthesis/run",
        headers=AUTH_HEADERS,
        json={
            "job_id": job_id,
            "organization_id": "org_fixture",
            "mode": "draft_cases",
            "provider": "deepeval",
            "options": {"case_prompt": "Translate 'hello' to French", "case_count": 3},
        },
    )
    assert submit.status_code == 202
    await wait_for_synthesis_status(client, job_id, "ready_for_review")
    body = (await client.get(f"/synthesis/{job_id}/results", headers=AUTH_HEADERS)).json()
    assert len(body["draft_samples"]) == 3
    assert body["draft_samples"][0]["input"] == "Variation 1 of: Translate 'hello' to French"
