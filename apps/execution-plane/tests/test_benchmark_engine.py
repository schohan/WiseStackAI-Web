"""Tests for metric scoring."""

from __future__ import annotations

import pytest

from app.jobs.benchmarks.benchmark_engine import (
    ROUTING_METRICS,
    BenchmarkEngine,
    MetricValidationError,
)
from app.jobs.benchmarks.dataset_normalizer import ExpectedToolCall, NormalizedRecord


def _record_with_tools(tools: list[ExpectedToolCall]) -> NormalizedRecord:
    return NormalizedRecord(
        index=0,
        input="do task",
        expected_output="ignored",
        expected_tools=tools,
    )


def test_score_text_mode_uses_similarity() -> None:
    record = NormalizedRecord(
        index=0,
        input="What is 2+2?",
        expected_output="four",
        expected_tools=[],
    )
    score = BenchmarkEngine.score(
        record=record,
        actual_output="the answer is four",
        actual_tools=[],
        metrics=["accuracy", "completeness", "output_presence"],
    )
    assert score.scores["accuracy"] > 0.0
    assert score.scores["completeness"] == score.scores["accuracy"]
    assert score.scores["output_presence"] == 1.0


def test_format_compliance_requires_valid_json_of_expected_type() -> None:
    record = NormalizedRecord(
        index=0,
        input="Return JSON",
        expected_output='{"answer": "four"}',
        expected_tools=[],
    )

    valid = BenchmarkEngine.score(
        record=record,
        actual_output='{"answer": 4}',
        actual_tools=[],
        metrics=["formatCompliance"],
    )
    invalid = BenchmarkEngine.score(
        record=record,
        actual_output="answer: 4",
        actual_tools=[],
        metrics=["formatCompliance"],
    )
    wrong_type = BenchmarkEngine.score(
        record=record,
        actual_output='["four"]',
        actual_tools=[],
        metrics=["formatCompliance"],
    )

    assert valid.scores["formatCompliance"] == 1.0
    assert invalid.scores["formatCompliance"] == 0.0
    assert wrong_type.scores["formatCompliance"] == 0.0


@pytest.mark.parametrize(
    ("output", "scores"),
    [
        ('{"queue":"subscriptions","topic":"billing"}', (1, 1, 1, 1)),
        ('{"topic":"billing","queue":"payments"}', (1, 0, 0, 1)),
        ('{"topic":"Billing","queue":"subscriptions"}', (0, 1, 0, 1)),
        ('{"topic":"billing"}', (0, 0, 0, 0)),
        ('{"topic":"billing","queue":"subscriptions","queue":"payments"}', (0, 0, 0, 0)),
        ('["billing","subscriptions"]', (0, 0, 0, 0)),
        ("billing / subscriptions", (0, 0, 0, 0)),
    ],
)
def test_ticket_routing_checks_fields_and_whole_ticket(
    output: str, scores: tuple[int, ...]
) -> None:
    record = NormalizedRecord(
        0,
        "route a ticket",
        '{"topic":"billing","queue":"subscriptions"}',
        [],
        kind="structured_output",
    )
    score = BenchmarkEngine.score(
        record=record, actual_output=output, actual_tools=[], metrics=list(ROUTING_METRICS)
    )
    assert score.scores == dict(
        zip(
            (
                "routing_topic_match",
                "routing_queue_match",
                "routing_ticket_pass",
                "routing_valid_output",
            ),
            scores,
            strict=True,
        )
    )


def test_ticket_routing_requires_reference_topic_and_queue() -> None:
    record = NormalizedRecord(
        0, "route a ticket", '{"topic":"billing"}', [], kind="structured_output"
    )
    with pytest.raises(MetricValidationError, match="topic.*queue"):
        BenchmarkEngine.validate_metrics(list(ROUTING_METRICS), [record])


def test_ordered_matching_requires_sequence() -> None:
    expected = [
        ExpectedToolCall("search", {"q": "a"}),
        ExpectedToolCall("summarize", {}),
    ]
    actual = [
        ExpectedToolCall("summarize", {}),
        ExpectedToolCall("search", {"q": "a"}),
    ]
    record = _record_with_tools(expected)
    score = BenchmarkEngine.score(
        record=record,
        actual_output="done",
        actual_tools=actual,
        metrics=["tool_accuracy", "completion_rate", "task_success_rate"],
        matching_mode="ordered",
    )
    assert score.scores["tool_accuracy"] < 1.0
    assert score.scores["task_success_rate"] == 0.0


def test_flexible_matching_ignores_order() -> None:
    expected = [
        ExpectedToolCall("search", {"q": "a"}),
        ExpectedToolCall("summarize", {}),
    ]
    actual = [
        ExpectedToolCall("summarize", {}),
        ExpectedToolCall("search", {"q": "a"}),
    ]
    record = _record_with_tools(expected)
    score = BenchmarkEngine.score(
        record=record,
        actual_output="done",
        actual_tools=actual,
        metrics=["tool_accuracy", "completion_rate", "task_success_rate"],
        matching_mode="flexible",
    )
    assert score.scores["tool_accuracy"] == 1.0
    assert score.scores["task_success_rate"] == 1.0


def test_task_success_rate_requires_all_tools() -> None:
    expected = [ExpectedToolCall("search", {"q": "a"})]
    actual: list[ExpectedToolCall] = []
    record = _record_with_tools(expected)
    score = BenchmarkEngine.score(
        record=record,
        actual_output="",
        actual_tools=actual,
        metrics=["tool_accuracy", "completion_rate", "task_success_rate"],
    )
    assert score.scores["completion_rate"] == 0.0
    assert score.scores["task_success_rate"] == 0.0


def test_unknown_metric_is_rejected_instead_of_scored_as_tool_accuracy() -> None:
    record = NormalizedRecord(0, "x", "answer", [])

    with pytest.raises(MetricValidationError, match="unsupported benchmark metric.*made_up"):
        BenchmarkEngine.score(
            record=record,
            actual_output="answer",
            actual_tools=[],
            metrics=["made_up"],
        )


@pytest.mark.parametrize(
    ("record", "metric", "reason"),
    [
        (NormalizedRecord(0, "x", "answer", []), "tool_accuracy", "no expected tool calls"),
        (_record_with_tools([ExpectedToolCall("search", {})]), "accuracy", "expects tool calls"),
        (NormalizedRecord(0, "x", "plain answer", []), "formatCompliance", "not JSON"),
    ],
)
def test_inapplicable_metric_is_rejected(
    record: NormalizedRecord,
    metric: str,
    reason: str,
) -> None:
    with pytest.raises(MetricValidationError, match=reason):
        BenchmarkEngine.score(
            record=record,
            actual_output="answer",
            actual_tools=[],
            metrics=[metric],
        )


def test_aggregate_averages_record_scores() -> None:
    first = BenchmarkEngine.score(
        record=NormalizedRecord(0, "x", "a", []),
        actual_output="a",
        actual_tools=[],
        metrics=["accuracy"],
    )
    second = BenchmarkEngine.score(
        record=NormalizedRecord(1, "y", "b", []),
        actual_output="c",
        actual_tools=[],
        metrics=["accuracy"],
    )
    run_metrics = BenchmarkEngine.aggregate([first, second], ["accuracy"])
    assert 0.0 <= run_metrics.scores["accuracy"] <= 1.0
