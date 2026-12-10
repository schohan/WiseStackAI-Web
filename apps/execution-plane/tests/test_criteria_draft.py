"""Criteria drafting: prompt, parsing, and the registry keeping drafted criteria across restarts."""

from __future__ import annotations

import json
from datetime import UTC, datetime

import pytest

from app.contracts.schemas import GoldenSynthesisRequest
from app.jobs.job_store import StoredJob
from app.jobs.synthesis.criteria_draft import (
    criteria_prompt,
    criteria_request,
    mock_criteria,
    parse_criteria,
)
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry


def test_prompt_keeps_the_users_words_and_task() -> None:
    prompt = criteria_prompt("Cites every price", "Research or long report")
    assert "Cites every price" in prompt
    assert "Research or long report" in prompt
    assert '{"criteria"' in prompt


def test_parse_criteria_reads_fenced_json_and_drops_repeats() -> None:
    text = (
        "```json\n"
        + json.dumps(
            {
                "criteria": [
                    "- Names three vendors",
                    "Cites sources",
                    "cites sources",
                    "Under 800 words",
                ]
            }
        )
        + "\n```"
    )
    assert parse_criteria(text) == ("Names three vendors", "Cites sources", "Under 800 words")


@pytest.mark.parametrize(
    "text", ["not json", json.dumps({"criteria": ["Only one"]}), json.dumps({"other": []})]
)
def test_parse_criteria_rejects_thin_or_bad_responses(text: str) -> None:
    with pytest.raises(ValueError):
        parse_criteria(text)


def test_criteria_request_needs_a_description() -> None:
    request = GoldenSynthesisRequest(
        job_id="j", organization_id="o", mode="draft_criteria", provider="deepeval"
    )
    with pytest.raises(ValueError, match="description"):
        criteria_request(request)


def test_mock_criteria_is_deterministic() -> None:
    assert mock_criteria("A. B") == mock_criteria("A. B")
    assert mock_criteria("A. B")[:2] == ("Meets this requirement: A", "Meets this requirement: B")


def test_registry_restores_drafted_criteria() -> None:
    now = datetime.now(UTC)
    stored = StoredJob(
        job_id="crit-1",
        kind="synthesis",
        status="ready_for_review",
        scenario_name="mock",
        progress=1.0,
        message=None,
        error_message=None,
        payload=None,
        result={"draft_samples": [], "draft_criteria": ["Cites sources"]},
        trace=None,
        started_at=now,
        completed_at=now,
        lease_owner=None,
        lease_expires_at=None,
    )
    entry = SynthesisJobRegistry().restore(stored)
    assert entry.draft_criteria == ["Cites sources"]
