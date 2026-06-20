"""Build poll-API result payloads from per-record evaluation scores."""

from __future__ import annotations

from dataclasses import dataclass

from app.core.evaluation_engine import RecordScore, RunMetrics
from app.core.schemas import BackendModelSummary, BackendResultRow, ModelMeta, StoredJobResults


@dataclass(frozen=True)
class RecordEvaluationResult:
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


def _composite_score(scores: dict[str, float]) -> float:
    if not scores:
        return 0.0
    total = 0.0
    for metric, value in scores.items():
        total += 1 - value if metric == "hallucinationRate" else value
    return total / len(scores)


class ResultAggregator:
    @staticmethod
    def build_job_results(
        *,
        per_record: list[RecordEvaluationResult],
        model_ids: list[str],
        metrics: list[str],
        run_metrics: RunMetrics | None = None,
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
                    metadata={
                        "latency_ms": float(row.latency_ms),
                        "token_count": float(row.token_count),
                        "cost": float(row.cost),
                    },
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

        _ = run_metrics  # reserved for future summary.metrics on callback payload
        return StoredJobResults(summary={"model_results": model_results}, results=results)
