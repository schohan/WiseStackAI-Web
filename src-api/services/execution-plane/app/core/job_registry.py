"""In-memory eval job registry (per-process, lost on restart)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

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
    def __init__(self) -> None:
        self._jobs: dict[str, JobEntry] = {}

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

    def set_trace_events(self, run_id: str, events: list[TraceEvent]) -> None:
        entry = self._jobs.get(run_id)
        if entry:
            entry.trace_events = list(events)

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
