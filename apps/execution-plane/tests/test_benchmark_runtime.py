"""Tests for benchmark runtime orchestration."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import pytest

from app.jobs.benchmarks.benchmark_runtime import (
    BenchmarkRuntime,
    _runtime_messages,
    status_error_message,
)
from app.jobs.benchmarks.dataset_normalizer import DatasetNormalizer, ExpectedToolCall
from app.jobs.benchmarks.job_registry import JobRegistry
from app.jobs.benchmarks.submit_payload import parse_eval_submit_payload
from app.providers.inference_client import InferenceError, InferenceResponse, MockInferenceClient


def _case(case_id: str, input_value: str, expected_value: str) -> dict:
    return {
        "id": case_id,
        "kind": "text_generation",
        "input": input_value,
        "expected": {"type": "equals", "value": expected_value},
        "environment": {},
        "metadata": {},
        "tags": ["runtime"],
    }


def _runtime_payload(**overrides: object):
    body = {
        "run_id": "run_runtime_unit",
        "dataset": {
            "samples": [
                _case("case-1", "Q1", "answer one"),
                _case("case-2", "Q2", "answer two"),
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
            "metrics": ["accuracy", "completeness"],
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

    runtime = BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=4,
        inference=MockInferenceClient(run_id=payload.run_id),
    )
    stored = await runtime.run()

    assert stored is not None
    assert len(stored.results) == 4  # 2 samples × 2 models
    assert len(stored.summary["model_results"]) == 2
    assert registry.get(payload.run_id).status == "completed"
    assert registry.get(payload.run_id).trace_events


@pytest.mark.asyncio
async def test_routing_summary_keeps_failed_calls_in_the_denominator() -> None:
    class RoutingInference:
        async def infer(self, *, record, model, run_index):
            if record.id == "failed-call":
                raise InferenceError("provider rejected the request", permanent=True)
            return InferenceResponse(
                text='{"topic":"billing","queue":"subscriptions"}',
                tool_calls=[],
                latency_ms=10,
                token_count=10,
                cost=0.01,
            )

    expected = '{"topic":"billing","queue":"subscriptions"}'
    cases = [
        {**_case(case_id, "Change my plan", expected), "kind": "structured_output"}
        for case_id in ("routed", "failed-call")
    ]
    payload = _runtime_payload(
        dataset={"samples": cases},
        model_ids=["model_a"],
        eval_config={
            "metrics": ["routing_ticket_pass", "routing_queue_match", "routing_valid_output"]
        },
    )
    registry = JobRegistry()
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    stored = await BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=2,
        inference=RoutingInference(),
    ).run()
    assert stored is not None
    assert len(stored.results) == 1
    assert stored.summary["model_results"][0].scores == {
        "routing_ticket_pass": 0.5,
        "routing_queue_match": 0.5,
        "routing_valid_output": 1.0,
    }


@pytest.mark.asyncio
async def test_results_keep_the_served_host_and_real_cost_and_models_carry_the_hosting_list() -> (
    None
):
    seen_hosts: list[list[str] | None] = []

    class HostedInference:
        async def infer(self, *, record, model, run_index):
            del record, run_index
            seen_hosts.append(model.hosting_only)
            return InferenceResponse(
                text="answer one",
                tool_calls=[],
                latency_ms=5,
                token_count=4,
                cost=0.0003,
                cost_from_provider=True,
                provider="Amazon Bedrock",
                generation_id="gen-1",
                served_model="acme/alpha",
            )

    payload = _runtime_payload(
        model_ids=["model_a"],
        models=[
            {
                "model_id": "model_a",
                "display_name": "Model A",
                "provider_id": "openai",
                "hosting_only": ["amazon-bedrock"],
            }
        ],
    )
    registry = JobRegistry()
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    stored = await BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=2,
        inference=HostedInference(),
    ).run()
    assert stored is not None
    assert seen_hosts == [["amazon-bedrock"], ["amazon-bedrock"]]
    meta = stored.results[0].metadata
    assert (
        meta["provider"],
        meta["provider_cost_usd"],
        meta["generation_id"],
        meta["served_model"],
    ) == (
        "Amazon Bedrock",
        0.0003,
        "gen-1",
        "acme/alpha",
    )


class _CountingInference:
    def __init__(self) -> None:
        self.calls = 0

    async def infer(self, *, record, model, run_index):
        del record, model, run_index
        self.calls += 1
        raise AssertionError("inference must not run for invalid metrics")


@pytest.mark.asyncio
async def test_runtime_rejects_invalid_metric_before_inference() -> None:
    registry = JobRegistry()
    payload = _runtime_payload(
        run_id="run_runtime_invalid_metric",
        eval_config={"metrics": ["not_a_metric"]},
    )
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    inference = _CountingInference()
    runtime = BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        inference=inference,
    )

    stored = await runtime.run()

    assert stored is None
    assert inference.calls == 0
    final = registry.get(payload.run_id)
    assert final.status == "failed"
    assert final.error_message is not None
    assert "unsupported benchmark metric" in final.error_message
    assert "not_a_metric" in final.error_message


@pytest.mark.asyncio
async def test_runtime_requires_a_judge_before_inference() -> None:
    registry = JobRegistry()
    payload = _runtime_payload(
        run_id="run_runtime_missing_judge",
        eval_config={"metrics": ["faithfulness"]},
    )
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    inference = _CountingInference()
    runtime = BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        inference=inference,
    )

    stored = await runtime.run()

    assert stored is None
    assert inference.calls == 0
    final = registry.get(payload.run_id)
    assert final.status == "failed"
    assert final.error_message is not None
    assert "judge model is required" in final.error_message


@pytest.mark.asyncio
async def test_runtime_cancel_stops_before_completion() -> None:
    registry = JobRegistry()
    payload = _runtime_payload(
        run_id="run_runtime_cancel",
        dataset={"samples": [_case(f"case-{i}", f"Q{i}", f"A{i}") for i in range(20)]},
    )
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )

    runtime = BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        max_concurrent_records=2,
        inference=MockInferenceClient(run_id=payload.run_id),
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

    async def infer(self, *, record, model, run_index):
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
    runtime = BenchmarkRuntime(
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


class _BranchingToolInference:
    def __init__(self) -> None:
        self.turn = 0

    async def infer(self, **_kwargs):  # type: ignore[no-untyped-def]
        raise AssertionError("agent runtime must use typed turns")

    async def infer_turn(self, **_kwargs):  # type: ignore[no-untyped-def]
        self.turn += 1
        if self.turn == 1:
            return InferenceResponse(
                text="",
                tool_calls=[ExpectedToolCall("second", {"id": 2})],
                latency_ms=1,
                token_count=2,
                cost=0,
                is_final=False,
            )
        if self.turn == 2:
            return InferenceResponse(
                text="",
                tool_calls=[ExpectedToolCall("first", {"id": 1})],
                latency_ms=1,
                token_count=2,
                cost=0,
                is_final=False,
            )
        return InferenceResponse(
            text="done",
            tool_calls=[],
            latency_ms=1,
            token_count=1,
            cost=0,
        )


@pytest.mark.asyncio
async def test_agent_tool_loop_accepts_flexible_trajectory_and_emits_trace_events() -> None:
    registry = JobRegistry()
    payload = _runtime_payload(
        run_id="run_agent_trace",
        dataset={
            "samples": [
                {
                    "id": "agent-1",
                    "kind": "agent",
                    "input": [{"role": "user", "content": "run tools"}],
                    "expected": {
                        "type": "equals",
                        "value": {
                            "expected_tools": [
                                {"tool_name": "first", "arguments": {"id": 1}},
                                {"tool_name": "second", "arguments": {"id": 2}},
                            ]
                        },
                    },
                    "environment": {
                        "tools": [
                            {"name": "first", "parameters": {"type": "object"}},
                            {"name": "second", "parameters": {"type": "object"}},
                        ],
                        "tool_fixtures": {"first": {"value": "one"}, "second": {"value": "two"}},
                    },
                    "metadata": {},
                    "tags": ["agent"],
                }
            ]
        },
        model_ids=["model_a"],
        eval_config={"metrics": ["task_success_rate"], "matching_mode": "flexible"},
    )
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    runtime = BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        inference=_BranchingToolInference(),
        max_agent_steps=3,
    )
    stored = await runtime.run()
    assert stored is not None
    assert stored.results[0].scores["task_success_rate"] == 1.0
    event_types = [event.event_type for event in registry.get(payload.run_id).trace_events]
    assert {
        "inference_request",
        "inference_response",
        "tool_call",
        "tool_result",
        "state_update",
    } <= set(event_types)


def test_runtime_messages_pass_retrieved_chunks_not_reference_context() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                {
                    "id": "rag-1",
                    "kind": "rag",
                    "input": {
                        "query": "Can I work remotely from California?",
                        "retrieved_contexts": [
                            {
                                "id": "hr-remote-v3",
                                "source": "Remote Work Policy",
                                "content": "Employees may work remotely from approved US states: CA, NY, TX, WA, and CO.",
                            },
                            {
                                "id": "hr-pto-v2",
                                "source": "PTO Policy",
                                "content": "Full-time employees accrue 15 PTO days per year.",
                            },
                        ],
                    },
                    "context": {
                        "reference_contexts": [
                            {
                                "id": "hr-remote-v3",
                                "source": "Remote Work Policy",
                                "content": "Employees may work remotely from approved US states: CA, NY, TX, WA, and CO.",
                            }
                        ],
                        "reference_context_ids": ["hr-remote-v3"],
                    },
                    "expected": {
                        "type": "equals",
                        "value": {
                            "text": "Yes. California is an approved remote-work state.",
                            "citations": ["hr-remote-v3"],
                        },
                    },
                    "environment": {},
                    "metadata": {},
                    "tags": ["rag"],
                }
            ]
        }
    )
    messages = _runtime_messages(dataset.records[0])
    assert [message.role for message in messages] == ["system", "user"]
    assert messages[0].content.startswith("[1] ")
    assert "\n\n[2] " in messages[0].content
    assert "Remote Work Policy" in messages[0].content
    assert "PTO Policy" in messages[0].content
    assert messages[1].content == "Can I work remotely from California?"
    assert "reference_contexts" not in messages[0].content


class _CapturingInference:
    def __init__(self) -> None:
        self.messages: list[list[object]] = []

    async def infer(self, **_kwargs):  # type: ignore[no-untyped-def]
        raise AssertionError("runs use typed turns")

    async def infer_turn(self, **kwargs):  # type: ignore[no-untyped-def]
        self.messages.append(kwargs["messages"])
        return InferenceResponse(text="$12.50", tool_calls=[], latency_ms=1, token_count=1, cost=0)


@pytest.mark.asyncio
async def test_runtime_sends_case_images_once_per_file() -> None:
    registry = JobRegistry()
    case = _case("receipt-1", "What is the total?", "$12.50")
    case["files"] = [
        {"fileId": "f1", "name": "r.png", "mimeType": "image/png", "url": "http://cp/api/files/t"}
    ]
    payload = _runtime_payload(run_id="run_case_files", dataset={"samples": [case]})
    entry = registry.register(
        run_id=payload.run_id,
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    fetched: list[str] = []

    async def fetch(url: str) -> tuple[int, bytes]:
        fetched.append(url)
        return 200, b"\x89PNG\r\n\x1a\nimg"

    inference = _CapturingInference()
    runtime = BenchmarkRuntime(
        payload=payload,
        registry=registry,
        abort_event=entry.abort_event,
        inference=inference,
        file_fetch=fetch,
    )
    stored = await runtime.run()
    assert stored is not None
    assert fetched == ["http://cp/api/files/t"]
    assert len(inference.messages) == 2
    user = inference.messages[0][-1]
    assert user.content[0] == {"type": "text", "text": "What is the total?"}  # type: ignore[attr-defined]
    assert user.content[1]["image_url"]["url"].startswith("data:image/png;base64,")  # type: ignore[attr-defined]
