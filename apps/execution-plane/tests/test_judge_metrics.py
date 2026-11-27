"""Judge scoring keeps claim evidence separate and skips shared retriever metrics."""

from __future__ import annotations

import json

import pytest

from app.contracts.schemas import BackendModelSummary
from app.jobs.evaluations.dataset_normalizer import DatasetNormalizer, NormalizedRecord
from app.jobs.evaluations.evaluation_engine import EvaluationEngine
from app.jobs.evaluations.judge_metrics import JudgeCompletion, score_judge_metrics
from app.jobs.evaluations.model_ranking import assign_model_ranks


class ScriptedJudge:
    def __init__(self) -> None:
        self.calls: list[tuple[str, str]] = []

    async def complete_text(self, *, system: str, user: str) -> JudgeCompletion:
        self.calls.append((system, user))
        if "Extract atomic factual claims" in system:
            if "24/7" in user and "99.9" in user:
                claims = ["uptime is 99.9%", "support is 24/7"]
            elif "99.9" in user:
                claims = ["uptime is 99.9%"]
            else:
                claims = ["unrelated claim"]
            return JudgeCompletion(text=json.dumps({"claims": claims}), token_count=3)
        if "addresses the question" in system:
            return JudgeCompletion(
                text=json.dumps({"relevant": True, "reason": "on topic"}), token_count=2
            )
        if "each passage is relevant" in system:
            payload = json.loads(user)
            verdicts = []
            for index, passage in enumerate(payload["passages"]):
                verdicts.append(
                    {
                        "passage": index,
                        "relevant": payload["question"].lower() in passage.lower(),
                        "reason": "overlap",
                    }
                )
            return JudgeCompletion(text=json.dumps({"verdicts": verdicts}), token_count=4)
        payload = json.loads(user)
        evidence = payload["evidence"].lower()
        verdicts = []
        for claim in payload["claims"]:
            supported = claim.lower() in evidence
            verdicts.append(
                {
                    "claim": claim,
                    "supported": supported,
                    "reason": "overlap" if supported else "missing",
                }
            )
        return JudgeCompletion(text=json.dumps({"verdicts": verdicts}), token_count=5)


def _record(**overrides: object) -> NormalizedRecord:
    values = {
        "index": 0,
        "input": "What is the SLA?",
        "expected_output": "",
        "reference": "uptime is 99.9%. support is 24/7",
        "reference_contexts": ["passage-only-secret uptime is 99.9%"],
    }
    values.update(overrides)
    return NormalizedRecord(**values)  # type: ignore[arg-type]


@pytest.mark.asyncio
async def test_faithfulness_uses_passages_and_not_the_reference() -> None:
    judge = ScriptedJudge()
    record = _record(reference="reference-secret support is 24/7")
    scores, evidence, tokens = await score_judge_metrics(
        record=record,
        actual_output="uptime is 99.9% and support is 24/7",
        metrics=["faithfulness"],
        caller=judge,
        shared_passages=True,
    )
    assert scores["faithfulness"] == 0.5
    assert tokens > 0
    assert evidence["prompt_template_id"] == "rag-claim-v1"
    joined = "\n".join(user for _, user in judge.calls)
    assert "passage-only-secret" in joined
    assert "reference-secret" not in joined


@pytest.mark.asyncio
async def test_factual_correctness_is_claim_f1_against_the_reference() -> None:
    judge = ScriptedJudge()
    scores, evidence, _tokens = await score_judge_metrics(
        record=_record(),
        actual_output="uptime is 99.9%",
        metrics=["factual_correctness"],
        caller=judge,
        shared_passages=False,
    )
    assert scores["factual_correctness"] == 0.6667
    assert evidence["metrics"]["factual_correctness"]["precision"] == 1.0
    assert evidence["metrics"]["factual_correctness"]["recall"] == 0.5
    joined = "\n".join(user for _, user in judge.calls)
    assert "passage-only-secret" not in joined


@pytest.mark.asyncio
async def test_answer_relevancy_sees_only_the_question_and_answer() -> None:
    judge = ScriptedJudge()
    scores, _evidence, _tokens = await score_judge_metrics(
        record=_record(),
        actual_output="The SLA is 99.9% uptime.",
        metrics=["answer_relevancy"],
        caller=judge,
        shared_passages=True,
    )
    assert scores["answer_relevancy"] == 1.0
    _system, user = judge.calls[0]
    assert json.loads(user) == {
        "question": "What is the SLA?",
        "answer": "The SLA is 99.9% uptime.",
    }


@pytest.mark.asyncio
async def test_shared_passages_skip_retriever_judges() -> None:
    judge = ScriptedJudge()
    scores, evidence, tokens = await score_judge_metrics(
        record=_record(),
        actual_output="uptime is 99.9%",
        metrics=["contextual_precision", "contextual_recall", "contextual_relevancy"],
        caller=judge,
        shared_passages=True,
    )
    assert scores == {}
    assert tokens == 0
    assert judge.calls == []
    assert evidence["metrics"]["contextual_precision"]["verdict"] == "not_scored"


@pytest.mark.asyncio
async def test_contextual_precision_weights_passage_rank() -> None:
    judge = ScriptedJudge()
    record = _record(
        input="answer",
        reference_contexts=["noise", "the answer is here"],
    )
    scores, _evidence, _tokens = await score_judge_metrics(
        record=record,
        actual_output="unused",
        metrics=["contextual_precision"],
        caller=judge,
        shared_passages=False,
    )
    assert scores["contextual_precision"] == 0.5


def test_missing_judge_inputs_are_not_scored_as_zero() -> None:
    record = NormalizedRecord(0, "question", "answer")
    score = EvaluationEngine.score(
        record=record,
        actual_output="I don't know",
        actual_tools=[],
        metrics=["faithfulness", "label_match", "abstention"],
    )
    assert score.scores == {}


def test_label_match_and_abstention_are_deterministic() -> None:
    record = NormalizedRecord(
        0,
        "question",
        "",
        expected_labels={"policy": "allow"},
        answerable=False,
    )
    score = EvaluationEngine.score(
        record=record,
        actual_output="I don't know, so I allow nothing else.",
        actual_tools=[],
        metrics=["label_match", "abstention"],
    )
    assert score.scores == {"label_match": 1.0, "abstention": 1.0}


def test_rank_prefers_factual_correctness_then_cost() -> None:
    rows = [
        BackendModelSummary(
            model_id="a", scores={"factual_correctness": 0.4, "faithfulness": 1}, rank=0
        ),
        BackendModelSummary(
            model_id="b", scores={"factual_correctness": 0.9, "faithfulness": 0}, rank=0
        ),
        BackendModelSummary(model_id="judge", scores={"factual_correctness": 1}, rank=0),
    ]
    assign_model_ranks(
        rows,
        costs={"a": 0.1, "b": 5, "judge": 0},
        latencies={"a": 10, "b": 10, "judge": 1},
        judge_model_id="judge",
    )
    assert [(row.model_id, row.rank) for row in rows] == [("b", 1), ("a", 2), ("judge", 0)]


def test_normalizer_lifts_reference_and_labels() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                {
                    "id": "rag-1",
                    "kind": "rag",
                    "input": {"query": "What is the SLA?"},
                    "context": {"reference_contexts": ["[SLA] 99.9% uptime"]},
                    "expected": {"type": "equals", "value": {"text": "99.9% uptime"}},
                    "environment": {},
                    "metadata": {},
                    "tags": ["rag"],
                    "expectedLabels": {"policy": "allow"},
                    "answerable": True,
                }
            ]
        }
    )
    record = dataset.records[0]
    assert record.reference == "99.9% uptime"
    assert record.reference_contexts == ["[SLA] 99.9% uptime"]
    assert record.expected_labels == {"policy": "allow"}
    assert record.answerable is True
