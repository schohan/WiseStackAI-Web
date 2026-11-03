"""Tests for metric scoring."""

from __future__ import annotations

import pytest

from app.core.dataset_normalizer import ExpectedToolCall, NormalizedRecord
from app.core.evaluation_engine import EvaluationEngine, MetricValidationError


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
    score = EvaluationEngine.score(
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

    valid = EvaluationEngine.score(
        record=record,
        actual_output='{"answer": 4}',
        actual_tools=[],
        metrics=["formatCompliance"],
    )
    invalid = EvaluationEngine.score(
        record=record,
        actual_output="answer: 4",
        actual_tools=[],
        metrics=["formatCompliance"],
    )
    wrong_type = EvaluationEngine.score(
        record=record,
        actual_output='["four"]',
        actual_tools=[],
        metrics=["formatCompliance"],
    )

    assert valid.scores["formatCompliance"] == 1.0
    assert invalid.scores["formatCompliance"] == 0.0
    assert wrong_type.scores["formatCompliance"] == 0.0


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
    score = EvaluationEngine.score(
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
    score = EvaluationEngine.score(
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
    score = EvaluationEngine.score(
        record=record,
        actual_output="",
        actual_tools=actual,
        metrics=["tool_accuracy", "completion_rate", "task_success_rate"],
    )
    assert score.scores["completion_rate"] == 0.0
    assert score.scores["task_success_rate"] == 0.0


def test_unknown_metric_is_rejected_instead_of_scored_as_tool_accuracy() -> None:
    record = NormalizedRecord(0, "x", "answer", [])

    with pytest.raises(MetricValidationError, match="unsupported evaluation metric.*made_up"):
        EvaluationEngine.score(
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
        EvaluationEngine.score(
            record=record,
            actual_output="answer",
            actual_tools=[],
            metrics=[metric],
        )


def test_aggregate_averages_record_scores() -> None:
    first = EvaluationEngine.score(
        record=NormalizedRecord(0, "x", "a", []),
        actual_output="a",
        actual_tools=[],
        metrics=["accuracy"],
    )
    second = EvaluationEngine.score(
        record=NormalizedRecord(1, "y", "b", []),
        actual_output="c",
        actual_tools=[],
        metrics=["accuracy"],
    )
    run_metrics = EvaluationEngine.aggregate([first, second], ["accuracy"])
    assert 0.0 <= run_metrics.scores["accuracy"] <= 1.0
