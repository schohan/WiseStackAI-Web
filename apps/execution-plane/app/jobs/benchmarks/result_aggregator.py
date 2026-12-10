"""Build poll-API result payloads from per-record benchmark scores."""

from __future__ import annotations

from dataclasses import dataclass

from app.contracts.schemas import BackendModelSummary, BackendResultRow, StoredJobResults
from app.jobs.benchmarks.benchmark_engine import RecordScore, RunMetrics
from app.jobs.benchmarks.field_scoring import summary_score_keys
from app.jobs.benchmarks.model_ranking import assign_model_ranks


@dataclass(frozen=True)
class RecordBenchmarkResult:
    model_id: str
    sample_index: int
    run_index: int
    input: str
    expected_output: str
    actual_output: str
    scores: RecordScore
    latency_ms: int
    token_count: int
    cost: float
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    cached_tokens: int | None = None
    reasoning_tokens: int | None = None
    provider_cost_usd: float | None = None
    finish_reason: str | None = None
    native_finish_reason: str | None = None
    generation_id: str | None = None
    served_model: str | None = None
    provider: str | None = None
    evaluator_evidence: dict | None = None
    judge_tokens: int | None = None


def _result_metadata(row: RecordBenchmarkResult) -> dict[str, float | str]:
    metadata: dict[str, float | str] = {
        "latency_ms": float(row.latency_ms),
        "token_count": float(row.token_count),
        "cost": float(row.cost),
    }
    numeric = {
        "prompt_tokens": row.prompt_tokens,
        "completion_tokens": row.completion_tokens,
        "cached_tokens": row.cached_tokens,
        "reasoning_tokens": row.reasoning_tokens,
        "provider_cost_usd": row.provider_cost_usd,
    }
    for key, value in numeric.items():
        if value is not None:
            metadata[key] = float(value)
    text = {
        "finish_reason": row.finish_reason,
        "native_finish_reason": row.native_finish_reason,
        "generation_id": row.generation_id,
        "served_model": row.served_model,
        "provider": row.provider,
    }
    for key, value in text.items():
        if value:
            metadata[key] = value
    if row.judge_tokens is not None:
        metadata["judge_tokens"] = float(row.judge_tokens)
    return metadata


def _mean(values: list[float]) -> float:
    if not values:
        return 0.0
    return sum(values) / len(values)


class ResultAggregator:
    @staticmethod
    def build_job_results(
        *,
        per_record: list[RecordBenchmarkResult],
        model_ids: list[str],
        metrics: list[str],
        run_metrics: RunMetrics | None = None,
        judge_model_id: str | None = None,
        planned_per_model: int = 0,
    ) -> StoredJobResults:
        results: list[BackendResultRow] = []
        for row in per_record:
            results.append(
                BackendResultRow(
                    model_id=row.model_id,
                    sample_index=row.sample_index,
                    run_index=row.run_index,
                    input=row.input,
                    expected_output=row.expected_output,
                    actual_output=row.actual_output,
                    scores=dict(row.scores.scores),
                    metadata=_result_metadata(row),
                    evaluator_evidence=row.evaluator_evidence,
                )
            )

        totals: dict[str, dict[str, float]] = {model_id: {} for model_id in model_ids}
        counts: dict[str, dict[str, int]] = {model_id: {} for model_id in model_ids}
        costs: dict[str, list[float]] = {model_id: [] for model_id in model_ids}
        latencies: dict[str, list[float]] = {model_id: [] for model_id in model_ids}

        for row in results:
            if row.model_id not in totals:
                continue
            for metric in summary_score_keys(metrics, row.scores):
                if metric not in row.scores:
                    continue
                totals[row.model_id][metric] = (
                    totals[row.model_id].get(metric, 0.0) + row.scores[metric]
                )
                counts[row.model_id][metric] = counts[row.model_id].get(metric, 0) + 1
            costs[row.model_id].append(float(row.metadata.get("cost", 0.0)))
            latencies[row.model_id].append(float(row.metadata.get("latency_ms", 0.0)))

        model_results: list[BackendModelSummary] = []
        for model_id in model_ids:
            if not counts[model_id] and not costs[model_id]:
                continue
            scores = {
                metric: round(
                    totals[model_id][metric]
                    / (
                        max(planned_per_model, counts[model_id][metric])
                        if metric
                        in {"routing_ticket_pass", "routing_queue_match", "routing_topic_match"}
                        else counts[model_id][metric]
                    ),
                    4,
                )
                for metric in counts[model_id]
                if counts[model_id].get(metric, 0) > 0
            }
            model_results.append(BackendModelSummary(model_id=model_id, scores=scores, rank=0))

        assign_model_ranks(
            model_results,
            costs={model_id: _mean(values) for model_id, values in costs.items()},
            latencies={model_id: _mean(values) for model_id, values in latencies.items()},
            judge_model_id=judge_model_id,
        )

        _ = run_metrics  # reserved for future summary.metrics on callback payload
        return StoredJobResults(summary={"model_results": model_results}, results=results)
