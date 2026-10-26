"""Tests for evaluation runtime orchestration."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import pytest

from app.core.evaluation_runtime import EvaluationRuntime, status_error_message
from app.core.inference_client import InferenceError
from app.core.job_registry import JobRegistry
from app.core.submit_payload import parse_eval_submit_payload


def _runtime_payload(**overrides: object):
    body = {
        "run_id": "run_runtime_unit",
        "dataset": {
            "samples": [
                {"input": "Q1", "expected_output": "answer one"},
                {"input": "Q2", "expected_output": "answer two"},
            ]
        },
        "agent_config": {
            "organization_id": "org_fixture",
            "model_id": "model_a",
            "provider_id": "openai",
        },
        "model_ids": ["model_a", "model_b"],
        "runs_per_sample": 1,
        "eval_config": {
            "metrics": ["tool_accuracy", "completion_rate", "task_success_rate"],
            "matching_mode": "flexible",
        },
        "models": [
            {"model_id": "model_a", "display_name": "Model A", "provider_id": "openai"},
            {"model_id": "model_b", "display_name": "Model B", "provider_id": "openai"},
        ],
    }
    body.update(overrides)
    return parse_eval_submit_payload(body)


@pytest.mark.asyncio
async def test_runtime_completes_multi_model_job() -> None:
    registry = JobRegistry()
    payload = _runtime_payload()
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )

    runtime = EvaluationRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=4,
    )
    stored = await runtime.run()

    assert stored is not None
    assert len(stored.results) == 4  # 2 samples × 2 models
    assert len(stored.summary["model_results"]) == 2
    assert registry.get(payload.run_id).status == "completed"
    assert registry.get(payload.run_id).trace_events


@pytest.mark.asyncio
async def test_runtime_cancel_stops_before_completion() -> None:
    registry = JobRegistry()
    payload = _runtime_payload(
        run_id="run_runtime_cancel",
        dataset={
            "samples": [{"input": f"Q{i}", "expected_output": f"A{i}"} for i in range(20)]
        },
    )
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )

    runtime = EvaluationRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=2,
    )

    task = asyncio.create_task(runtime.run())

    await asyncio.sleep(0.05)
    entry.abort_event.set()
    registry.cancel(payload.run_id)

    result = await task
    assert result is None
    final = registry.get(payload.run_id)
    assert final.status == "cancelled"


class _FailingInference:
    def __init__(self, message: str) -> None:
        self._message = message

    async def infer(self, *, record, model, run_index):  # noqa: ANN001
        del record, model, run_index
        raise InferenceError(self._message, permanent=True)


async def _fail_job(message: str, run_id: str):
    registry = JobRegistry()
    payload = _runtime_payload(run_id=run_id, model_ids=["model_a"], runs_per_sample=1)
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    runtime = EvaluationRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        inference=_FailingInference(message),
    )
    await runtime.run()
    return registry.get(payload.run_id)


@pytest.mark.asyncio
async def test_runtime_records_unit_failure_detail() -> None:
    entry = await _fail_job("model is no longer available", "run_runtime_unit_failed")
    assert entry.status == "failed"
    assert entry.error_message is not None
    assert "no longer available" in entry.error_message


@pytest.mark.asyncio
async def test_runtime_keeps_credit_failures_identifiable() -> None:
    entry = await _fail_job(
        "Insufficient credits: balance 0, required 4",
        "run_runtime_credits",
    )
    assert entry.status == "failed"
    assert entry.error_message is not None
    assert "Insufficient credits" in entry.error_message


def test_status_error_message_prefers_a_credit_failure() -> None:
    message = status_error_message(
        [
            "model is no longer available",
            "provider returned 402 insufficient credits",
        ]
    )
    assert "insufficient credits" in message.lower()
