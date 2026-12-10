"""Retrieval cases: rank a case's corpus by embedding similarity and score the ranking.

Relevance is binary: a document is relevant when its id is in the case's `relevant_ids`.
"""

from __future__ import annotations

import json
import math
from collections.abc import Sequence

RETRIEVAL_K = 5
RETRIEVAL_METRICS = frozenset({"recall_at_5", "mrr", "ndcg_at_5"})


def cosine(a: Sequence[float], b: Sequence[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    norm = math.sqrt(sum(x * x for x in a)) * math.sqrt(sum(y * y for y in b))
    return dot / norm if norm else 0.0


def rank_corpus(
    query: Sequence[float], documents: Sequence[tuple[str, Sequence[float]]]
) -> list[str]:
    """Document ids, most similar to the query first. Ties keep corpus order."""
    scored = [
        (cosine(query, vector), position, doc_id)
        for position, (doc_id, vector) in enumerate(documents)
    ]
    scored.sort(key=lambda item: (-item[0], item[1]))
    return [doc_id for _, _, doc_id in scored]


def ranked_ids_from_output(actual_output: str) -> list[str]:
    """The ranking a retrieval unit stored as its output: a JSON list of ids. Anything else ranks nothing."""
    try:
        value = json.loads(actual_output)
    except (TypeError, ValueError):
        return []
    return [item for item in value if isinstance(item, str)] if isinstance(value, list) else []


def first_hit_rank(relevant_ids: Sequence[str], ranked_ids: Sequence[str]) -> int | None:
    relevant = set(relevant_ids)
    return next(
        (position for position, doc_id in enumerate(ranked_ids, 1) if doc_id in relevant), None
    )


def score_retrieval(
    relevant_ids: Sequence[str], ranked_ids: Sequence[str], k: int = RETRIEVAL_K
) -> dict[str, float]:
    relevant = set(relevant_ids)
    if not relevant:
        return {metric: 0.0 for metric in RETRIEVAL_METRICS}
    top = list(ranked_ids[:k])
    hits = [1.0 if doc_id in relevant else 0.0 for doc_id in top]
    recall = sum(hits) / min(len(relevant), k)
    first = first_hit_rank(relevant_ids, ranked_ids)
    mrr = 1.0 / first if first else 0.0
    dcg = sum(hit / math.log2(position + 1) for position, hit in enumerate(hits, 1))
    ideal = sum(1.0 / math.log2(position + 1) for position in range(1, min(len(relevant), k) + 1))
    return {
        "recall_at_5": round(recall, 4),
        "mrr": round(mrr, 4),
        "ndcg_at_5": round(dcg / ideal, 4),
    }
