"""Deterministic mock evaluation results for Phase 0."""

from __future__ import annotations

import random

from app.core.schemas import (
    BackendModelSummary,
    BackendResultRow,
    EvalSubmitPayload,
    ModelMeta,
    StoredJobResults,
)


def _samples_from_dataset(dataset: dict) -> list[dict[str, str]]:
    raw = dataset.get("samples")
    if not isinstance(raw, list):
        return []
    rows: list[dict[str, str]] = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        rows.append(
            {
                "input": str(item.get("input") or ""),
                "expected_output": str(
                    item.get("expected_output") or item.get("expectedOutput") or ""
                ),
            }
        )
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
    cost = (tokens / 1000) * pricing.get("input1kTokens", 0.001) + (
        tokens / 1000
    ) * pricing.get("output1kTokens", 0.002)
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


def _composite_score(scores: dict[str, float]) -> float:
    if not scores:
        return 0.0
    total = 0.0
    for metric, value in scores.items():
        total += 1 - value if metric == "hallucinationRate" else value
    return total / len(scores)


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

    for sample_index, sample in enumerate(samples):
        for model_id in model_ids:
            meta = meta_by_id.get(model_id) or ModelMeta(
                model_id=model_id,
                display_name=model_id[-6:],
                provider_id=payload.agent_config.provider_id,
            )
            for run_index in range(runs_per_sample):
                scores = {metric: _mock_score(metric) for metric in metrics}
                results.append(
                    BackendResultRow(
                        model_id=model_id,
                        sample_index=sample_index,
                        run_index=run_index,
                        input=sample["input"],
                        expected_output=sample["expected_output"],
                        actual_output=_mock_output(sample["expected_output"], meta.display_name),
                        scores=scores,
                        metadata=_mock_metadata(sample, meta),
                    )
                )

    model_totals: dict[str, dict[str, float | int]] = {}
    for model_id in model_ids:
        model_totals[model_id] = {"count": 0, **{metric: 0.0 for metric in metrics}}

    for row in results:
        entry = model_totals[row.model_id]
        entry["count"] = int(entry["count"]) + 1
        for metric in metrics:
            entry[metric] = float(entry.get(metric, 0.0)) + row.scores.get(metric, 0.0)

    model_results: list[BackendModelSummary] = []
    for model_id in model_ids:
        entry = model_totals[model_id]
        count = int(entry["count"])
        if count == 0:
            continue
        scores = {metric: round(float(entry[metric]) / count, 4) for metric in metrics}
        model_results.append(BackendModelSummary(model_id=model_id, scores=scores, rank=0))

    model_results.sort(key=lambda item: _composite_score(item.scores), reverse=True)
    for index, item in enumerate(model_results):
        item.rank = index + 1

    return StoredJobResults(summary={"model_results": model_results}, results=results)
