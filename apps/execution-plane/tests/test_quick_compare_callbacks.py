"""Quick Compare pushes its status (and outputs once completed) to the control plane."""

from __future__ import annotations

from datetime import UTC, datetime

from app.callbacks.control_plane_client import ControlPlaneClient
from app.contracts.schemas import QuickCompareRunOutput, QuickCompareStatusCallback
from app.jobs.job_store import CallbackOutboxItem, JobSnapshot
from app.jobs.quick_compare.quick_compare_job_registry import QuickCompareJobRegistry


class FakeStore:
    def __init__(self) -> None:
        self.snapshots: list[JobSnapshot] = []
        self.callbacks: list[CallbackOutboxItem] = []

    def enqueue(self, snapshot: JobSnapshot) -> None:
        self.snapshots.append(snapshot)

    def enqueue_callback(self, item: CallbackOutboxItem) -> None:
        self.callbacks.append(item)


def _registry(base_url: str = "http://control:4321") -> tuple[QuickCompareJobRegistry, FakeStore]:
    store = FakeStore()
    registry = QuickCompareJobRegistry(store, callbacks=ControlPlaneClient(base_url, "token"))  # type: ignore[arg-type]
    return registry, store


def test_every_state_change_queues_one_status_callback() -> None:
    registry, store = _registry()
    started = datetime(2026, 12, 9, tzinfo=UTC)
    registry.register(job_id="job1", status="queued", started_at=started)
    registry.set_status("job1", "running", progress=0.0, message="Running models")
    registry.set_status("job1", "running", progress=0.5)
    output = QuickCompareRunOutput(inference_id="openai/gpt-5.5", text="14 days", latency_ms=12)
    registry.set_status(
        "job1",
        "completed",
        progress=1.0,
        completed_at=started,
        outputs=[output],
        message="Quick Compare complete",
    )

    assert [item.path for item in store.callbacks] == [
        "/api/internal/quick-compare/job1/status"
    ] * 4
    assert {item.event_type for item in store.callbacks} == {"quick_compare_status"}
    assert [item.body["status"] for item in store.callbacks] == [
        "queued",
        "running",
        "running",
        "completed",
    ]
    assert all("outputs" not in item.body for item in store.callbacks[:3])
    final = store.callbacks[-1].body
    assert final["progress"] == 1.0
    assert final["outputs"] == [
        {"inference_id": "openai/gpt-5.5", "text": "14 days", "latency_ms": 12}
    ]
    assert len({item.dedupe_key for item in store.callbacks}) == 4
    for item in store.callbacks:
        QuickCompareStatusCallback.model_validate(item.body)


def test_failed_job_sends_status_without_outputs() -> None:
    registry, store = _registry()
    registry.register(job_id="job2", status="running", started_at=datetime.now(UTC))
    registry.set_status(
        "job2",
        "failed",
        progress=1.0,
        outputs=[QuickCompareRunOutput(inference_id="a/b", error="Request timed out")],
        error_message="1 of 1 models failed",
    )
    final = store.callbacks[-1].body
    assert final["status"] == "failed" and final["error_message"] == "1 of 1 models failed"
    assert "outputs" not in final


def test_no_callbacks_without_a_control_plane_url() -> None:
    registry, store = _registry(base_url="")
    registry.register(job_id="job3", status="queued", started_at=datetime.now(UTC))
    assert store.snapshots and not store.callbacks


def test_callbacks_echo_the_control_plane_run_id() -> None:
    from app.contracts.schemas import QuickCompareRunModel, QuickCompareRunRequest

    registry, store = _registry()
    request = QuickCompareRunRequest(
        job_id="job4",
        organization_id="org",
        prompt="hi",
        models=[QuickCompareRunModel(inference_id="a/b")],
        metadata={"run_id": "run-2", "mock_scenario": "success-fast"},
    )
    registry.register(job_id="job4", status="queued", started_at=datetime.now(UTC), request=request)
    body = store.callbacks[-1].body
    assert body["run_id"] == "run-2"
    QuickCompareStatusCallback.model_validate(body)
