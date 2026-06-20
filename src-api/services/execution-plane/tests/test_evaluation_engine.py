"""Tests for metric scoring."""

from __future__ import annotations

from app.core.dataset_normalizer import ExpectedToolCall, NormalizedRecord
from app.core.evaluation_engine import EvaluationEngine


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
        metrics=["accuracy", "completion_rate", "task_success_rate"],
    )
    assert score.scores["completion_rate"] == 1.0
    assert score.scores["accuracy"] > 0.0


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
