"""Control-plane callbacks and Prometheus text."""

from __future__ import annotations

import json
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import httpx
import pytest

from app.callbacks.callback_outbox import CallbackOutboxWorker
from app.callbacks.control_plane_client import ControlPlaneClient
from app.contracts.schemas import BackendModelSummary, BackendResultRow, StoredJobResults
from app.jobs.evaluations.job_registry import JobRegistry
from app.jobs.evaluations.metrics import RunMetrics
from app.jobs.evaluations.trace_recorder import TraceEvent
from app.jobs.job_store import JobStore


def _results() -> StoredJobResults:
    return StoredJobResults(
        summary={
            "model_results": [BackendModelSummary(model_id="m1", scores={"accuracy": 1}, rank=1)]
        },
        results=[
            BackendResultRow(
                model_id="m1",
                sample_index=0,
                run_index=0,
                input="2+2",
                expected_output="4",
                actual_output="4",
                scores={"accuracy": 1},
                metadata={"latency_ms": 1, "token_count": 2, "cost": 0},
            )
        ],
    )


@pytest.mark.asyncio
async def test_callback_posts_status_trace_and_idempotent_result_shape(mongo_job_uri: str) -> None:
    seen: list[tuple[str, dict]] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen.append((request.url.path, json.loads(request.content)))
        assert request.headers["authorization"] == "Bearer test-token"
        return httpx.Response(200, json={"ok": True})

    client = ControlPlaneClient(
        "http://control.test",
        "test-token",
        transport=httpx.MockTransport(handler),
    )
    async with _outbox(mongo_job_uri, client) as (store, worker):
        registry = JobRegistry(store, callbacks=client)
        registry.register(
            run_id="run_cb",
            status="queued",
            started_at=datetime.now(UTC),
            scenario_name="runtime",
        )
        registry.set_trace_events(
            "run_cb",
            [
                TraceEvent(
                    run_id="run_cb",
                    event_type="agent_message",
                    timestamp="2026-10-21T00:00:00+00:00",
                )
            ],
        )
        await store.drain()
        await worker.deliver_ready()
        registry.set_status("run_cb", "completed", progress=1, results=_results())
        await store.drain()
        await worker.deliver_ready()

    paths = [path for path, _ in seen]
    assert paths == [
        "/api/internal/evaluations/run_cb/status",
        "/api/internal/evaluations/run_cb/trace",
        "/api/internal/evaluations/run_cb/status",
        "/api/internal/evaluations/run_cb/result",
    ]
    result = seen[-1][1]
    assert result["job_id"] == "run_cb"
    assert result["status"] == "completed"
    assert result["results"][0]["actual_output"] == "4"


@pytest.mark.asyncio
async def test_callback_retries_server_errors(mongo_job_uri: str) -> None:
    calls = {"n": 0}

    def handler(request: httpx.Request) -> httpx.Response:
        del request
        calls["n"] += 1
        if calls["n"] < 3:
            return httpx.Response(503, json={"error": "unavailable"})
        return httpx.Response(200, json={"ok": True})

    client = ControlPlaneClient(
        "http://control.test",
        "test-token",
        transport=httpx.MockTransport(handler),
    )
    async with _outbox(mongo_job_uri, client) as (store, worker):
        registry = JobRegistry(store, callbacks=client)
        registry.register(
            run_id="run_retry",
            status="queued",
            started_at=datetime.now(UTC),
            scenario_name="runtime",
        )
        registry.set_status("run_retry", "running", progress=0.2)
        await store.drain()
        assert await worker.deliver_ready() == 0
        assert calls["n"] == 1
        await store._callbacks.update_many(
            {"state": "pending"}, {"$set": {"available_at": datetime.now(UTC)}}
        )
        assert await worker.deliver_ready() == 0
        assert calls["n"] == 2
        await store._callbacks.update_many(
            {"state": "pending"}, {"$set": {"available_at": datetime.now(UTC)}}
        )
        assert await worker.deliver_ready() == 1
        assert calls["n"] == 3


@asynccontextmanager
async def _outbox(uri: str, client: ControlPlaneClient):
    store = JobStore(uri, seal_key=None, owner="worker")
    await store.setup()
    try:
        yield store, CallbackOutboxWorker(store=store, client=client)
    finally:
        await store.close()


def test_metrics_render_counters_and_histogram() -> None:
    metrics = RunMetrics()
    started = datetime(2026, 10, 21, tzinfo=UTC)
    finished = datetime(2026, 10, 21, 0, 0, 2, tzinfo=UTC)
    metrics.record(
        kind="eval", previous="queued", status="running", started_at=started, completed_at=None
    )
    metrics.record(
        kind="eval",
        previous="running",
        status="completed",
        started_at=started,
        completed_at=finished,
    )
    text = metrics.render()
    assert 'execution_plane_runs_started_total{kind="eval"} 1' in text
    assert 'execution_plane_runs_finished_total{kind="eval",status="completed"} 1' in text
    assert 'execution_plane_run_duration_seconds_count{kind="eval"} 1' in text
    assert 'le="+Inf"' in text
