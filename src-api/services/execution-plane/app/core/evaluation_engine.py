"""Metric scoring for evaluation runs."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Literal

from app.core.dataset_normalizer import ExpectedToolCall, NormalizedRecord

MatchingMode = Literal["ordered", "flexible", "dag"]


@dataclass(frozen=True)
class RecordScore:
    scores: dict[str, float]
    matched_tools: int
    expected_tools: int


@dataclass(frozen=True)
class RunMetrics:
    scores: dict[str, float]


def _normalize_text(value: str) -> set[str]:
    tokens = re.findall(r"[a-z0-9]+", value.lower())
    return set(tokens)


def _text_similarity(actual: str, expected: str) -> float:
    if not expected.strip():
        return 1.0 if actual.strip() else 0.0
    expected_tokens = _normalize_text(expected)
    actual_tokens = _normalize_text(actual)
    if not expected_tokens:
        return 1.0 if actual.strip() else 0.0
    overlap = expected_tokens & actual_tokens
    return round(len(overlap) / len(expected_tokens), 4)


def _arguments_match(expected: dict, actual: dict) -> float:
    if not expected:
        return 1.0
    if not actual:
        return 0.0
    matched = 0
    for key, value in expected.items():
        if key in actual and str(actual[key]) == str(value):
            matched += 1
    return matched / len(expected)


def _tool_matches(expected: ExpectedToolCall, actual: ExpectedToolCall) -> tuple[bool, float]:
    if expected.tool_name != actual.tool_name:
        return False, 0.0
    arg_score = _arguments_match(expected.arguments, actual.arguments)
    return arg_score >= 0.999, arg_score


class EvaluationEngine:
    STANDARD_METRICS = ("tool_accuracy", "completion_rate", "task_success_rate")

    @staticmethod
    def score(
        *,
        record: NormalizedRecord,
        actual_output: str,
        actual_tools: list[ExpectedToolCall],
        metrics: list[str],
        matching_mode: MatchingMode = "ordered",
    ) -> RecordScore:
        if matching_mode == "dag":
            matching_mode = "flexible"

        if record.expected_tools:
            tool_scores = EvaluationEngine._score_tools(
                expected=record.expected_tools,
                actual=actual_tools,
                mode=matching_mode,
            )
        else:
            similarity = _text_similarity(actual_output, record.expected_output)
            tool_scores = {
                "tool_accuracy": similarity,
                "completion_rate": 1.0 if actual_output.strip() else 0.0,
                "task_success_rate": 1.0 if similarity >= 0.8 else round(similarity, 4),
            }

        scores: dict[str, float] = {}
        for metric in metrics:
            if metric in tool_scores:
                scores[metric] = tool_scores[metric]
            elif metric == "accuracy":
                scores[metric] = _text_similarity(actual_output, record.expected_output)
            else:
                scores[metric] = tool_scores.get("tool_accuracy", 0.0)

        return RecordScore(
            scores=scores,
            matched_tools=tool_scores.get("_matched", 0),
            expected_tools=len(record.expected_tools),
        )

    @staticmethod
    def _score_tools(
        *,
        expected: list[ExpectedToolCall],
        actual: list[ExpectedToolCall],
        mode: MatchingMode,
    ) -> dict[str, float]:
        if not expected:
            return {
                "tool_accuracy": 1.0,
                "completion_rate": 1.0,
                "task_success_rate": 1.0,
                "_matched": 0,
            }

        if mode == "ordered":
            matched_count = 0
            arg_scores: list[float] = []
            for index, exp in enumerate(expected):
                if index >= len(actual):
                    arg_scores.append(0.0)
                    continue
                ok, arg_score = _tool_matches(exp, actual[index])
                arg_scores.append(arg_score)
                if ok:
                    matched_count += 1
            tool_accuracy = round(sum(arg_scores) / len(expected), 4)
            completion_rate = round(min(1.0, len(actual) / len(expected)), 4)
        else:
            remaining = list(actual)
            matched_count = 0
            arg_scores = []
            for exp in expected:
                best_score = 0.0
                best_index: int | None = None
                for index, act in enumerate(remaining):
                    ok, arg_score = _tool_matches(exp, act)
                    if arg_score > best_score:
                        best_score = arg_score
                        best_index = index
                        if ok:
                            break
                arg_scores.append(best_score)
                if best_index is not None and best_score >= 0.999:
                    matched_count += 1
                    remaining.pop(best_index)
            tool_accuracy = round(sum(arg_scores) / len(expected), 4)
            completion_rate = round(matched_count / len(expected), 4)

        task_success_rate = 1.0 if matched_count == len(expected) and completion_rate >= 1.0 else 0.0
        if matched_count == len(expected) and tool_accuracy < 1.0:
            task_success_rate = round(tool_accuracy, 4)

        return {
            "tool_accuracy": tool_accuracy,
            "completion_rate": completion_rate,
            "task_success_rate": task_success_rate,
            "_matched": float(matched_count),
        }

    @staticmethod
    def aggregate(per_record: list[RecordScore], metrics: list[str]) -> RunMetrics:
        if not per_record:
            return RunMetrics(scores={metric: 0.0 for metric in metrics})

        totals = {metric: 0.0 for metric in metrics}
        for row in per_record:
            for metric in metrics:
                totals[metric] += row.scores.get(metric, 0.0)

        count = len(per_record)
        return RunMetrics(
            scores={metric: round(totals[metric] / count, 4) for metric in metrics},
        )

    @staticmethod
    def serialize_expected_output(record: NormalizedRecord) -> str:
        if record.expected_tools:
            payload = {
                "expected_tools": [
                    {"tool_name": tool.tool_name, "arguments": tool.arguments}
                    for tool in record.expected_tools
                ]
            }
            return json.dumps(payload)
        return record.expected_output
