"""rubric_score: one judge call per case, dataset criteria first, case criteria after."""

from __future__ import annotations

import json

import pytest

from app.contracts.schemas import BackendModelSummary
from app.jobs.benchmarks.benchmark_engine import BenchmarkEngine
from app.jobs.benchmarks.dataset_normalizer import (
    DatasetNormalizer,
    NormalizedRecord,
    criteria_list,
)
from app.jobs.benchmarks.judge_metrics import JudgeCompletion, score_judge_metrics
from app.jobs.benchmarks.model_ranking import assign_model_ranks


class CriteriaJudge:
    """Marks a criterion met when its last word appears in the answer."""

    def __init__(self) -> None:
        self.calls: list[dict[str, object]] = []

    async def complete_text(self, *, system: str, user: str) -> JudgeCompletion:
        assert "meets each criterion" in system
        payload = json.loads(user)
        self.calls.append(payload)
        answer = payload["answer"].lower()
        verdicts = [
            {"criterion": item, "met": item.split()[-1].lower() in answer, "reason": "checked"}
            for item in payload["criteria"]
        ]
        return JudgeCompletion(text=json.dumps({"verdicts": verdicts}), token_count=7)


def _record(**overrides: object) -> NormalizedRecord:
    values: dict[str, object] = {
        "index": 0,
        "input": "Compare the two vendors",
        "expected_output": "",
    }
    values.update(overrides)
    return NormalizedRecord(**values)  # type: ignore[arg-type]


@pytest.mark.asyncio
async def test_scores_share_of_dataset_and_case_criteria_met() -> None:
    judge = CriteriaJudge()
    scores, evidence, tokens = await score_judge_metrics(
        record=_record(rubric=("Mentions pricing",)),
        actual_output="Vendor A wins on uptime and support.",
        metrics=["rubric_score"],
        caller=judge,
        shared_passages=False,
        criteria=("Covers uptime", "Covers support", "Covers security"),
    )
    assert scores == {"rubric_score": 0.5}
    assert tokens == 7
    assert judge.calls[0]["criteria"] == [
        "Covers uptime",
        "Covers support",
        "Covers security",
        "Mentions pricing",
    ]
    assert judge.calls[0]["question"] == "Compare the two vendors"
    rubric = evidence["metrics"]["rubric_score"]
    assert (rubric["met"], rubric["criteria"]) == (2, 4)
    assert [row["met"] for row in rubric["verdicts"]] == [True, True, False, False]


@pytest.mark.asyncio
async def test_repeated_criteria_are_judged_once() -> None:
    judge = CriteriaJudge()
    scores, _, _ = await score_judge_metrics(
        record=_record(rubric=("Covers uptime",)),
        actual_output="uptime",
        metrics=["rubric_score"],
        caller=judge,
        shared_passages=False,
        criteria=("Covers uptime",),
    )
    assert scores == {"rubric_score": 1.0}
    assert judge.calls[0]["criteria"] == ["Covers uptime"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    ("output", "criteria", "reason"),
    [("An answer", (), "no criteria"), ("   ", ("Covers uptime",), "missing answer")],
)
async def test_not_scored_without_criteria_or_answer(
    output: str, criteria: tuple[str, ...], reason: str
) -> None:
    judge = CriteriaJudge()
    scores, evidence, tokens = await score_judge_metrics(
        record=_record(),
        actual_output=output,
        metrics=["rubric_score"],
        caller=judge,
        shared_passages=False,
        criteria=criteria,
    )
    assert scores == {}
    assert tokens == 0
    assert judge.calls == []
    assert evidence["metrics"]["rubric_score"] == {"verdict": "not_scored", "reason": reason}


@pytest.mark.asyncio
async def test_rejects_verdicts_that_do_not_match_the_criteria() -> None:
    class ShortJudge:
        async def complete_text(self, *, system: str, user: str) -> JudgeCompletion:
            return JudgeCompletion(text=json.dumps({"verdicts": [{"met": True}]}), token_count=1)

    with pytest.raises(ValueError, match="did not match the criteria"):
        await score_judge_metrics(
            record=_record(),
            actual_output="answer",
            metrics=["rubric_score"],
            caller=ShortJudge(),
            shared_passages=False,
            criteria=("One", "Two"),
        )


def test_criteria_list_reads_lines_and_lists() -> None:
    assert criteria_list(
        "- Cites sources\n* Covers risks\n\n1. Under 500 words\n- cites sources"
    ) == (
        "Cites sources",
        "Covers risks",
        "Under 500 words",
    )
    assert criteria_list(["  Names the winner ", 3, ""]) == ("Names the winner",)
    assert criteria_list(None) == ()
    assert len(criteria_list([f"Criterion {n}" for n in range(40)])) == 25


def test_normalizer_reads_case_rubric() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                {
                    "id": "r1",
                    "kind": "text_generation",
                    "input": "Research the EU AI Act",
                    "expected": {"type": "equals", "value": ""},
                    "environment": {},
                    "metadata": {},
                    "tags": [],
                    "rubric": "Names the risk tiers\nCites the official text",
                }
            ]
        }
    )
    assert dataset.records[0].rubric == ("Names the risk tiers", "Cites the official text")


def test_engine_accepts_rubric_score() -> None:
    BenchmarkEngine.validate_metrics(["rubric_score"], [_record()])


def test_criteria_met_outranks_other_scores() -> None:
    rows = [
        BackendModelSummary(
            model_id="a", scores={"rubric_score": 0.6, "factual_correctness": 1.0}, rank=0
        ),
        BackendModelSummary(
            model_id="b", scores={"rubric_score": 0.9, "factual_correctness": 0.2}, rank=0
        ),
    ]
    assign_model_ranks(rows, costs={}, latencies={})
    assert [(row.model_id, row.rank) for row in rows] == [("b", 1), ("a", 2)]
