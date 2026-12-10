"""Metric scoring for benchmark runs."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Literal

from app.jobs.benchmarks.dataset_normalizer import ExpectedToolCall, NormalizedRecord
from app.jobs.benchmarks.field_scoring import (
    FIELD_METRICS,
    FieldSpec,
    score_fields,
    summary_score_keys,
)
from app.jobs.benchmarks.judge_metrics import JUDGE_METRIC_IDS
from app.jobs.benchmarks.retrieval_scoring import (
    RETRIEVAL_METRICS,
    ranked_ids_from_output,
    score_retrieval,
)

MatchingMode = Literal["ordered", "flexible", "dag"]
ROUTING_METRICS = frozenset(
    {"routing_queue_match", "routing_topic_match", "routing_ticket_pass", "routing_valid_output"}
)


class MetricValidationError(ValueError):
    """Raised when a requested metric has no deterministic evaluator."""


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


def _is_json_output(value: str) -> bool:
    try:
        json.loads(value)
    except (TypeError, json.JSONDecodeError):
        return False
    return True


def _json_format_compliance(actual: str, expected: str) -> float:
    """Check JSON validity plus the expected top-level JSON value type."""
    try:
        expected_value = json.loads(expected)
        actual_value = json.loads(actual)
    except (TypeError, json.JSONDecodeError):
        return 0.0
    return 1.0 if type(actual_value) is type(expected_value) else 0.0


def _routing_fields(output: str) -> dict[str, str] | None:
    try:
        pairs = json.loads(output, object_pairs_hook=tuple)
    except (TypeError, json.JSONDecodeError):
        return None
    if not isinstance(pairs, tuple) or len(pairs) != 2:
        return None
    fields = dict(pairs)
    if fields.keys() != {"topic", "queue"} or not all(
        isinstance(value, str) and value.strip() for value in fields.values()
    ):
        return None
    return fields


def routing_scores(actual_output: str, expected_output: str) -> dict[str, float]:
    actual = _routing_fields(actual_output)
    expected = _routing_fields(expected_output)
    topic = bool(actual and expected and actual["topic"] == expected["topic"])
    queue = bool(actual and expected and actual["queue"] == expected["queue"])
    return {
        "routing_topic_match": float(topic),
        "routing_queue_match": float(queue),
        "routing_ticket_pass": float(topic and queue),
        "routing_valid_output": float(actual is not None),
    }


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


_REFUSAL_MARKERS = (
    "i don't know",
    "i do not know",
    "not enough information",
    "cannot answer",
    "can't answer",
    "insufficient information",
    "no information",
)


def _refuses(text: str) -> bool:
    lowered = text.lower()
    return any(marker in lowered for marker in _REFUSAL_MARKERS)


class BenchmarkEngine:
    STANDARD_METRICS = ("accuracy", "completeness")
    _TEXT_METRICS = frozenset({"accuracy", "completeness", "output_presence"})
    _FORMAT_METRICS = frozenset({"formatCompliance"})
    _TOOL_METRICS = frozenset({"tool_accuracy", "completion_rate", "task_success_rate"})
    SUPPORTED_METRICS = frozenset(
        _TEXT_METRICS | _FORMAT_METRICS | _TOOL_METRICS | ROUTING_METRICS | RETRIEVAL_METRICS
    )
    JUDGE_METRICS = JUDGE_METRIC_IDS
    OPTIONAL_METRICS = frozenset({"label_match", "abstention"})
    KNOWN_METRICS = frozenset(SUPPORTED_METRICS | JUDGE_METRICS | OPTIONAL_METRICS | FIELD_METRICS)

    @classmethod
    def validate_metrics(cls, metrics: list[str], records: list[NormalizedRecord]) -> None:
        """Ensure every requested metric has a defined evaluator for every record."""
        unsupported = sorted({metric for metric in metrics if metric not in cls.KNOWN_METRICS})
        if unsupported:
            raise MetricValidationError(
                f"unsupported benchmark metric(s): {', '.join(unsupported)}; "
                f"supported metrics: {', '.join(sorted(cls.KNOWN_METRICS))}",
            )

        for record in records:
            for metric in metrics:
                if (
                    metric in cls.JUDGE_METRICS
                    or metric in cls.OPTIONAL_METRICS
                    or metric in FIELD_METRICS
                ):
                    continue
                if not cls._metric_is_applicable(metric, record):
                    raise MetricValidationError(
                        f"metric '{metric}' is inapplicable to record {record.index}: "
                        f"{cls._metric_inapplicability_reason(metric, record)}",
                    )

    @classmethod
    def _metric_is_applicable(cls, metric: str, record: NormalizedRecord) -> bool:
        if record.kind == "retrieval":
            return metric in RETRIEVAL_METRICS or metric == "output_presence"
        if metric in RETRIEVAL_METRICS:
            return False
        if metric in cls._TOOL_METRICS:
            return bool(record.expected_tools)
        if metric in cls._TEXT_METRICS:
            return not record.expected_tools and bool(record.expected_output.strip())
        if metric in cls._FORMAT_METRICS:
            return not record.expected_tools and _is_json_output(record.expected_output)
        if metric in ROUTING_METRICS:
            return (
                record.kind == "structured_output"
                and _routing_fields(record.expected_output) is not None
            )
        return False

    @staticmethod
    def _metric_inapplicability_reason(metric: str, record: NormalizedRecord) -> str:
        if record.kind == "retrieval":
            return "retrieval cases are scored with recall_at_5, mrr and ndcg_at_5"
        if metric in RETRIEVAL_METRICS:
            return "only retrieval cases have a ranking to score"
        if metric in BenchmarkEngine._TOOL_METRICS:
            return "the record has no expected tool calls"
        if metric in BenchmarkEngine._FORMAT_METRICS:
            return "the expected output is not JSON"
        if metric in ROUTING_METRICS:
            return 'a structured output case must expect a JSON object with non-empty "topic" and "queue" strings'
        if record.expected_tools:
            return "the record expects tool calls, not a text output"
        return "the record has no expected text output"

    @staticmethod
    def score(
        *,
        record: NormalizedRecord,
        actual_output: str,
        actual_tools: list[ExpectedToolCall],
        metrics: list[str],
        matching_mode: MatchingMode = "ordered",
        field_schema: list[FieldSpec] | None = None,
    ) -> RecordScore:
        if matching_mode == "dag":
            matching_mode = "flexible"

        deferred = BenchmarkEngine.JUDGE_METRICS | BenchmarkEngine.OPTIONAL_METRICS | FIELD_METRICS
        strict = [metric for metric in metrics if metric not in deferred]
        if strict:
            BenchmarkEngine.validate_metrics(strict, [record])
        scores: dict[str, float] = {}
        matched = 0
        if strict:
            if record.kind == "retrieval":
                available_scores = {
                    **score_retrieval(record.relevant_ids, ranked_ids_from_output(actual_output)),
                    "output_presence": 1.0 if ranked_ids_from_output(actual_output) else 0.0,
                }
            elif record.expected_tools:
                available_scores = BenchmarkEngine._score_tools(
                    expected=record.expected_tools,
                    actual=actual_tools,
                    mode=matching_mode,
                )
            else:
                similarity = _text_similarity(actual_output, record.expected_output)
                available_scores = {
                    "accuracy": similarity,
                    "completeness": similarity,
                    "output_presence": 1.0 if actual_output.strip() else 0.0,
                }
                if "formatCompliance" in metrics:
                    available_scores["formatCompliance"] = _json_format_compliance(
                        actual_output,
                        record.expected_output,
                    )
                if ROUTING_METRICS.intersection(strict):
                    available_scores.update(routing_scores(actual_output, record.expected_output))
            scores = {metric: available_scores[metric] for metric in strict}
            matched = int(available_scores.get("_matched", 0))
        for metric in metrics:
            if metric not in BenchmarkEngine.OPTIONAL_METRICS:
                continue
            value = BenchmarkEngine._optional_score(metric, record, actual_output)
            if value is not None:
                scores[metric] = value

        if field_schema and FIELD_METRICS.intersection(metrics):
            raw_value = (
                record.raw_expected.get("value") if isinstance(record.raw_expected, dict) else None
            )
            expected = raw_value if isinstance(raw_value, dict) else record.expected_output
            field_scores = score_fields(field_schema, expected, actual_output)
            for key, value in field_scores.items():
                # Per-field keys always ride along; the two summary metrics only when requested.
                if key not in FIELD_METRICS or key in metrics:
                    scores[key] = value

        return RecordScore(
            scores=scores,
            matched_tools=matched,
            expected_tools=len(record.expected_tools),
        )

    @staticmethod
    def _optional_score(metric: str, record: NormalizedRecord, actual_output: str) -> float | None:
        if metric == "label_match":
            if not record.expected_labels:
                return None
            haystack = actual_output.lower()
            hits = sum(1 for value in record.expected_labels.values() if value.lower() in haystack)
            return round(hits / len(record.expected_labels), 4)
        if metric == "abstention":
            if record.answerable is None:
                return None
            refused = _refuses(actual_output)
            if record.answerable is False:
                return 1.0 if refused else 0.0
            return 0.0 if refused else 1.0
        return None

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

        task_success_rate = (
            1.0 if matched_count == len(expected) and completion_rate >= 1.0 else 0.0
        )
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
        unsupported = sorted(
            {metric for metric in metrics if metric not in BenchmarkEngine.KNOWN_METRICS}
        )
        if unsupported:
            raise MetricValidationError(
                f"unsupported benchmark metric(s): {', '.join(unsupported)}; "
                f"supported metrics: {', '.join(sorted(BenchmarkEngine.KNOWN_METRICS))}",
            )
        if not per_record:
            return RunMetrics(scores={})

        totals: dict[str, float] = {}
        counts: dict[str, int] = {}
        for row in per_record:
            for metric in summary_score_keys(metrics, row.scores):
                if metric not in row.scores:
                    continue
                totals[metric] = totals.get(metric, 0.0) + row.scores[metric]
                counts[metric] = counts.get(metric, 0) + 1

        return RunMetrics(
            scores={
                metric: round(totals[metric] / counts[metric], 4)
                for metric in counts
                if counts[metric] > 0
            },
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
