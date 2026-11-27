"""Unit tests for mock eval result generation."""

from __future__ import annotations

from app.jobs.evaluations.result_generator import generate_job_results
from app.jobs.evaluations.submit_payload import parse_eval_submit_payload
from tests.conftest import eval_submit_body


def test_generate_job_results_covers_models_and_samples() -> None:
    payload = parse_eval_submit_payload(eval_submit_body("job_gen_001"))

    stored = generate_job_results(payload)
    assert len(stored.results) == 2  # 1 sample × 2 models × 1 run
    assert len(stored.summary["model_results"]) == 2
    assert stored.summary["model_results"][0].rank == 1
    assert stored.summary["model_results"][1].rank == 2

    for row in stored.results:
        assert row.input
        assert row.expected_output
        assert row.actual_output.startswith("[Mock response from")
        assert row.scores
        assert row.metadata["latency_ms"] > 0


def test_generate_job_results_respects_runs_per_sample() -> None:
    payload = parse_eval_submit_payload(
        eval_submit_body("job_gen_002", runs_per_sample=3, model_ids=["model_a"])
    )
    stored = generate_job_results(payload)
    assert len(stored.results) == 3
