"""Deterministic mock benchmark results for Phase 0."""

from __future__ import annotations

import json
import random

from app.contracts.schemas import (
    BackendModelSummary,
    BackendResultRow,
    EvalSubmitPayload,
    ModelMeta,
    StoredJobResults,
)
from app.jobs.benchmarks.benchmark_engine import ROUTING_METRICS, routing_scores
from app.jobs.benchmarks.model_ranking import assign_model_ranks


def _expected_text(item: dict) -> str:
    direct = item.get("expected_output") or item.get("expectedOutput") or item.get("reference")
    if isinstance(direct, str) and direct.strip():
        return direct
    expected = item.get("expected")
    if not isinstance(expected, dict):
        return ""
    if expected.get("type") == "equals":
        value = expected.get("value")
        if isinstance(value, str):
            return value
        if isinstance(value, dict) and isinstance(value.get("text"), str):
            return value["text"]
        if isinstance(value, dict):
            return json.dumps(value, ensure_ascii=False)
    pattern = expected.get("pattern")
    return pattern if isinstance(pattern, str) else ""


def _samples_from_dataset(dataset: dict) -> list[dict[str, str]]:
    raw = dataset.get("samples")
    if not isinstance(raw, list):
        return []
    rows: list[dict[str, str]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        raw_input = item.get("input")
        if isinstance(raw_input, dict):
            text = next(
                (
                    raw_input[key]
                    for key in ("query", "user_query", "user_input", "question", "text")
                    if isinstance(raw_input.get(key), str) and raw_input[key].strip()
                ),
                "",
            )
            rendered_input = text or str(raw_input)
        else:
            rendered_input = str(raw_input or "")
        rows.append({"input": rendered_input, "expected_output": _expected_text(item)})
    return rows


def _mock_score(metric: str) -> float:
    ranges: dict[str, tuple[float, float]] = {
        "accuracy": (0.6, 0.98),
        "completeness": (0.55, 0.95),
        "relevance": (0.65, 0.99),
        "coherence": (0.7, 0.99),
        "hallucinationRate": (0.01, 0.3),
        "formatCompliance": (0.7, 1.0),
        "latency": (0.5, 0.95),
        "tool_accuracy": (0.85, 0.98),
        "completion_rate": (0.9, 0.99),
        "task_success_rate": (0.75, 0.95),
    }
    low, high = ranges.get(metric, (0.5, 0.95))
    return round(low + random.random() * (high - low), 4)


def _mock_output(expected: str, model_name: str) -> str:
    words = expected.split()
    keep_ratio = 0.7 + random.random() * 0.3
    kept = words[: max(1, int(len(words) * keep_ratio))]
    return f"[Mock response from {model_name}] {' '.join(kept)}"


def _mock_latency(meta: ModelMeta) -> int:
    base = meta.latency_p50_ms or 200
    return round(base * (0.8 + random.random() * 0.6))


def _mock_cost(meta: ModelMeta, input_text: str, expected: str) -> float:
    tokens = round((len(input_text) + len(expected)) / 4)
    pricing = meta.pricing or {"input1kTokens": 0.001, "output1kTokens": 0.002}
    cost = (tokens / 1000) * pricing.get("input1kTokens", 0.001) + (tokens / 1000) * pricing.get(
        "output1kTokens", 0.002
    )
    return round(cost, 6)


def _mock_metadata(sample: dict[str, str], meta: ModelMeta) -> dict[str, float | str]:
    prompt_tokens = round(len(sample["input"]) / 4)
    completion_tokens = round(len(sample["expected_output"]) / 4)
    return {
        "latency_ms": float(_mock_latency(meta)),
        "token_count": float(prompt_tokens + completion_tokens),
        "cost": float(_mock_cost(meta, sample["input"], sample["expected_output"])),
        "prompt_tokens": float(prompt_tokens),
        "completion_tokens": float(completion_tokens),
    }


def generate_job_results(payload: EvalSubmitPayload) -> StoredJobResults:
    samples = _samples_from_dataset(payload.dataset)
    metrics = (payload.eval_config.metrics if payload.eval_config else None) or [
        "accuracy",
        "completeness",
    ]
    runs_per_sample = payload.runs_per_sample or 1
    model_ids = payload.model_ids or [payload.agent_config.model_id]
    meta_by_id = {m.model_id: m for m in (payload.models or [])}

    results: list[BackendResultRow] = []
    routing = ROUTING_METRICS.intersection(metrics)

    for sample_index, sample in enumerate(samples):
        for model_id in model_ids:
            meta = meta_by_id.get(model_id) or ModelMeta(
                model_id=model_id,
                display_name=model_id[-6:],
                provider_id=payload.agent_config.provider_id,
            )
            for run_index in range(runs_per_sample):
                expected = sample["expected_output"]
                output = expected if routing else _mock_output(expected, meta.display_name)
                checked = routing_scores(output, expected) if routing else {}
                scores = {
                    metric: checked[metric] if metric in checked else _mock_score(metric)
                    for metric in metrics
                }
                results.append(
                    BackendResultRow(
                        model_id=model_id,
                        sample_index=sample_index,
                        run_index=run_index,
                        input=sample["input"],
                        expected_output=sample["expected_output"],
                        actual_output=output,
                        scores=scores,
                        metadata=_mock_metadata(sample, meta),
                    )
                )

    totals: dict[str, dict[str, float]] = {model_id: {} for model_id in model_ids}
    counts: dict[str, dict[str, int]] = {model_id: {} for model_id in model_ids}
    costs: dict[str, list[float]] = {model_id: [] for model_id in model_ids}
    latencies: dict[str, list[float]] = {model_id: [] for model_id in model_ids}
    for row in results:
        for metric, value in row.scores.items():
            totals[row.model_id][metric] = totals[row.model_id].get(metric, 0.0) + value
            counts[row.model_id][metric] = counts[row.model_id].get(metric, 0) + 1
        costs[row.model_id].append(float(row.metadata.get("cost", 0.0)))
        latencies[row.model_id].append(float(row.metadata.get("latency_ms", 0.0)))

    model_results: list[BackendModelSummary] = []
    for model_id in model_ids:
        if not counts[model_id]:
            continue
        scores = {
            metric: round(totals[model_id][metric] / counts[model_id][metric], 4)
            for metric in counts[model_id]
        }
        model_results.append(BackendModelSummary(model_id=model_id, scores=scores, rank=0))

    judge_model_id = None
    judge = payload.eval_config.judge if payload.eval_config else None
    if isinstance(judge, dict) and isinstance(judge.get("model_id"), str):
        judge_model_id = judge["model_id"]

    def _average(values: list[float]) -> float:
        return sum(values) / len(values) if values else 0.0

    assign_model_ranks(
        model_results,
        costs={model_id: _average(values) for model_id, values in costs.items()},
        latencies={model_id: _average(values) for model_id, values in latencies.items()},
        judge_model_id=judge_model_id,
    )

    return StoredJobResults(summary={"model_results": model_results}, results=results)
