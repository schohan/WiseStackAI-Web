"""Control-plane callbacks and Prometheus text."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime

import httpx
import pytest

from app.core.control_plane_client import ControlPlaneClient
from app.core.job_registry import JobRegistry
from app.core.metrics import RunMetrics
from app.core.schemas import BackendModelSummary, BackendResultRow, StoredJobResults
from app.core.trace_recorder import TraceEvent


def _results() -> StoredJobResults:
    return StoredJobResults(
        summary={"model_results": [BackendModelSummary(model_id="m1", scores={"accuracy": 1}, rank=1)]},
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
async def test_callback_posts_status_trace_and_idempotent_result_shape() -> None:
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
    registry = JobRegistry(callbacks=client)
    registry.register(
        run_id="run_cb",
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    registry.set_trace_events(
        "run_cb",
        [TraceEvent(run_id="run_cb", event_type="agent_message", timestamp="2026-10-21T00:00:00+00:00")],
    )
    await _drain()
    registry.set_status("run_cb", "completed", progress=1, results=_results())
    await _drain()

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
async def test_callback_retries_server_errors() -> None:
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
    registry = JobRegistry(callbacks=client)
    registry.register(
        run_id="run_retry",
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
    )
    registry.set_status("run_retry", "running", progress=0.2)
    await _drain()
    assert calls["n"] == 3


async def _drain() -> None:
    pending = [task for task in asyncio.all_tasks() if task is not asyncio.current_task()]
    if pending:
        await asyncio.gather(*pending)


def test_metrics_render_counters_and_histogram() -> None:
    metrics = RunMetrics()
    started = datetime(2026, 10, 21, tzinfo=UTC)
    finished = datetime(2026, 10, 21, 0, 0, 2, tzinfo=UTC)
    metrics.record(kind="eval", previous="queued", status="running", started_at=started, completed_at=None)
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
