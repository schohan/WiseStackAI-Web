"""Eval job registry. Durable rows live in JobStore. Callbacks are optional."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import structlog

from app.core.control_plane_client import ControlPlaneClient
from app.core.job_store import JobSnapshot, JobStore, StoredJob
from app.core.schemas import EvalSubmitPayload, ExecutionStatus, StoredJobResults
from app.core.trace_recorder import TraceEvent


@dataclass
class JobEntry:
    run_id: str
    status: ExecutionStatus
    started_at: datetime
    scenario_name: str
    progress: float = 0.0
    message: str | None = None
    completed_at: datetime | None = None
    results: StoredJobResults | None = None
    error_message: str | None = None
    payload: EvalSubmitPayload | None = None
    trace_events: list[TraceEvent] = field(default_factory=list)
    abort_event: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[Any] | None = None


class JobRegistry:
    def __init__(
        self,
        store: JobStore | None = None,
        callbacks: ControlPlaneClient | None = None,
    ) -> None:
        self.store = store
        self.callbacks = callbacks
        self._jobs: dict[str, JobEntry] = {}

    def _notify(self, entry: JobEntry, *, result: bool = False, trace: bool = False) -> None:
        client = self.callbacks
        if client is None or not client.enabled:
            return
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return
        task = loop.create_task(client.notify_eval(entry, result=result, trace=trace))
        task.add_done_callback(_consume_task_error)

    def _publish(self, entry: JobEntry) -> None:
        if self.store is None:
            return
        self.store.enqueue(
            JobSnapshot(
                job_id=entry.run_id,
                kind="eval",
                status=entry.status,
                scenario_name=entry.scenario_name,
                progress=entry.progress,
                message=entry.message,
                error_message=entry.error_message,
                payload=entry.payload.model_dump(mode="json") if entry.payload else None,
                result=entry.results.model_dump(mode="json") if entry.results else None,
                trace=[event.model_dump(mode="json") for event in entry.trace_events],
                started_at=entry.started_at,
                completed_at=entry.completed_at,
            )
        )

    def register(
        self,
        *,
        run_id: str,
        status: ExecutionStatus,
        started_at: datetime,
        scenario_name: str,
        progress: float = 0.0,
        payload: EvalSubmitPayload | None = None,
    ) -> JobEntry:
        entry = JobEntry(
            run_id=run_id,
            status=status,
            started_at=started_at,
            scenario_name=scenario_name,
            progress=progress,
            payload=payload,
        )
        self._jobs[run_id] = entry
        self._publish(entry)
        return entry

    def get(self, run_id: str) -> JobEntry | None:
        return self._jobs.get(run_id)

    def set_status(
        self,
        run_id: str,
        status: ExecutionStatus,
        *,
        message: str | None = None,
        progress: float | None = None,
        completed_at: datetime | None = None,
        results: StoredJobResults | None = None,
        error_message: str | None = None,
    ) -> None:
        entry = self._jobs.get(run_id)
        if not entry:
            return
        entry.status = status
        if message is not None:
            entry.message = message
        if progress is not None:
            entry.progress = progress
        if completed_at is not None:
            entry.completed_at = completed_at
        if results is not None:
            entry.results = results
        if error_message is not None:
            entry.error_message = error_message
        self._publish(entry)
        self._notify(entry, result=results is not None and status == "completed")

    def set_trace_events(self, run_id: str, events: list[TraceEvent]) -> None:
        entry = self._jobs.get(run_id)
        if entry:
            entry.trace_events = list(events)
            self._publish(entry)
            self._notify(entry, trace=True)

    def restore(self, stored: StoredJob) -> JobEntry:
        existing = self._jobs.get(stored.job_id)
        if existing:
            return existing
        payload = EvalSubmitPayload.model_validate(stored.payload) if stored.payload else None
        results = StoredJobResults.model_validate(stored.result) if stored.result else None
        trace = [TraceEvent.model_validate(event) for event in (stored.trace or [])]
        entry = JobEntry(
            run_id=stored.job_id,
            status=stored.status,  # type: ignore[arg-type]
            started_at=stored.started_at,
            scenario_name=stored.scenario_name or "runtime",
            progress=stored.progress,
            message=stored.message,
            completed_at=stored.completed_at,
            results=results,
            error_message=stored.error_message,
            payload=payload,
            trace_events=trace,
        )
        self._jobs[stored.job_id] = entry
        return entry

    def cancel(self, run_id: str) -> bool:
        entry = self._jobs.get(run_id)
        if not entry:
            return False
        entry.abort_event.set()
        if entry.task and not entry.task.done():
            entry.task.cancel()
        return True

    def attach_task(self, run_id: str, task: asyncio.Task[Any]) -> None:
        entry = self._jobs.get(run_id)
        if entry:
            entry.task = task

    def size(self) -> int:
        return len(self._jobs)

    def list_scenario_names(self) -> list[str]:
        return sorted({entry.scenario_name for entry in self._jobs.values()})

    def list_all(self) -> list[JobEntry]:
        return sorted(self._jobs.values(), key=lambda entry: entry.started_at, reverse=True)


def _consume_task_error(task: asyncio.Task[Any]) -> None:
    if task.cancelled():
        return
    error = task.exception()
    if error is not None:
        structlog.get_logger().warning("control plane notify task failed", err=str(error))
