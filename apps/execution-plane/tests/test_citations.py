"""Citation parsing and the citation_accuracy judge metric."""

from __future__ import annotations

import json

from app.jobs.benchmarks.citations import CitedSentence, cited_sentences, number_chunks
from app.jobs.benchmarks.dataset_normalizer import NormalizedRecord
from app.jobs.benchmarks.judge_metrics import JudgeCompletion, passages_for, score_judge_metrics

CHUNKS = ["Shipping is free over $50.", "Refunds take 14 days.", "Support is open 24/7."]


def test_number_chunks():
    assert number_chunks(["a", "b"]) == "[1] a\n\n[2] b"


def test_cited_sentences_finds_citations_and_attaches_trailing_ones():
    answer = "Refunds take 14 days [2]. Shipping is free over $50. [1]\nWe are happy to help. Support never closes [3, 2]."
    assert cited_sentences(answer) == [
        CitedSentence("Refunds take 14 days.", (2,)),
        CitedSentence("Shipping is free over $50.", (1,)),
        CitedSentence("Support never closes.", (3, 2)),
    ]
    assert cited_sentences("No citations here.") == []


class CitationJudge:
    """Supports a sentence when its words appear in one of its cited passages."""

    def __init__(self) -> None:
        self.calls = 0

    async def complete_text(self, *, system: str, user: str) -> JudgeCompletion:
        self.calls += 1
        assert "cited passages support it" in system
        rows = json.loads(user)["sentences"]
        verdicts = [
            {
                "sentence": row["sentence"],
                "supported": any(
                    row["sentence"].rstrip(".").lower() in p.lower() for p in row["cited_passages"]
                ),
            }
            for row in rows
        ]
        return JudgeCompletion(text=json.dumps({"verdicts": verdicts}), token_count=2)


def _record() -> NormalizedRecord:
    return NormalizedRecord(
        index=0,
        input="How long do refunds take?",
        expected_output="",
        kind="rag",
        context=list(CHUNKS),
    )


async def test_citation_accuracy_scores_share_of_supported_cited_sentences():
    judge = CitationJudge()
    answer = "Refunds take 14 days [2]. Support is open 24/7 [1]. Extra detail [9]."
    scores, evidence, _ = await score_judge_metrics(
        record=_record(),
        actual_output=answer,
        metrics=["citation_accuracy"],
        caller=judge,
        shared_passages=False,
    )
    # [2] supports, [1] does not, [9] points at no chunk.
    assert scores["citation_accuracy"] == round(1 / 3, 4)
    assert evidence["metrics"]["citation_accuracy"]["invalid_citations"] == 1
    assert judge.calls == 1


async def test_citation_accuracy_skips_answers_without_citations():
    judge = CitationJudge()
    scores, evidence, _ = await score_judge_metrics(
        record=_record(),
        actual_output="Refunds take 14 days.",
        metrics=["citation_accuracy"],
        caller=judge,
        shared_passages=False,
    )
    assert "citation_accuracy" not in scores
    assert evidence["metrics"]["citation_accuracy"]["verdict"] == "not_scored"
    assert judge.calls == 0


def test_rag_passages_are_the_chunks_the_model_saw():
    record = NormalizedRecord(
        index=0,
        input="q",
        expected_output="",
        kind="rag",
        context=list(CHUNKS),
        reference_contexts=[CHUNKS[1]],
    )
    assert passages_for(record) == tuple(CHUNKS)
