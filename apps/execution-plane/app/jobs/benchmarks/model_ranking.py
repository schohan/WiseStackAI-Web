"""Rank candidate models without folding judge diagnostics into the score."""

from __future__ import annotations

from app.contracts.schemas import BackendModelSummary

RANK_EXCLUDED_METRICS = frozenset(
    {
        "faithfulness",
        "citation_accuracy",
        "answer_relevancy",
        "contextual_precision",
        "contextual_recall",
        "contextual_relevancy",
        "label_match",
    }
)


def _quality(scores: dict[str, float]) -> float:
    routing = scores.get("routing_ticket_pass")
    if routing is not None:
        return routing
    # The user's own definition of a good answer comes first.
    rubric = scores.get("rubric_score")
    if rubric is not None:
        return rubric
    fields = scores.get("field_accuracy")
    if fields is not None:
        return fields
    factual = scores.get("factual_correctness")
    if factual is not None:
        return factual
    ndcg = scores.get("ndcg_at_5")
    if ndcg is not None:
        return ndcg
    rankable = [
        value
        for metric, value in scores.items()
        if metric not in RANK_EXCLUDED_METRICS and not metric.startswith("field:")
    ]
    if not rankable:
        return 0.0
    return sum(rankable) / len(rankable)


def assign_model_ranks(
    rows: list[BackendModelSummary],
    *,
    costs: dict[str, float],
    latencies: dict[str, float],
    judge_model_id: str | None = None,
) -> None:
    """Higher quality wins (criteria met, else fields, else factual correctness), then lower cost, then lower latency.

    The judge model is left at rank 0 when it is also a candidate.
    """
    eligible: list[BackendModelSummary] = []
    excluded: list[BackendModelSummary] = []
    for row in rows:
        if judge_model_id and row.model_id == judge_model_id:
            row.rank = 0
            excluded.append(row)
        else:
            eligible.append(row)
    eligible.sort(
        key=lambda row: (
            _quality(row.scores),
            -costs.get(row.model_id, 0.0),
            -latencies.get(row.model_id, 0.0),
        ),
        reverse=True,
    )
    for index, row in enumerate(eligible, start=1):
        row.rank = index
    rows[:] = [*eligible, *excluded]
