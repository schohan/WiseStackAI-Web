"""In-memory model matcher job registry (per-process, lost on restart)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.core.schemas import ExecutionStatus, ModelMatcherRunOutput, ModelMatcherRunRequest


@dataclass
class ModelMatcherJobEntry:
    job_id: str
    status: ExecutionStatus
    started_at: datetime
    progress: float = 0.0
    message: str | None = None
    completed_at: datetime | None = None
    request: ModelMatcherRunRequest | None = None
    scenario_name: str | None = None
    outputs: list[ModelMatcherRunOutput] | None = None
    error_message: str | None = None
    abort_event: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[Any] | None = None


class ModelMatcherJobRegistry:
    def __init__(self) -> None:
        self._jobs: dict[str, ModelMatcherJobEntry] = {}

    def register(
        self,
        *,
        job_id: str,
        status: ExecutionStatus,
        started_at: datetime,
        request: ModelMatcherRunRequest | None = None,
        scenario_name: str | None = None,
        progress: float = 0.0,
    ) -> ModelMatcherJobEntry:
        entry = ModelMatcherJobEntry(
            job_id=job_id,
            status=status,
            started_at=started_at,
            request=request,
            scenario_name=scenario_name,
            progress=progress,
        )
        self._jobs[job_id] = entry
        return entry

    def get(self, job_id: str) -> ModelMatcherJobEntry | None:
        return self._jobs.get(job_id)

    def set_status(
        self,
        job_id: str,
        status: ExecutionStatus,
        *,
        message: str | None = None,
        progress: float | None = None,
        completed_at: datetime | None = None,
        outputs: list[ModelMatcherRunOutput] | None = None,
        error_message: str | None = None,
    ) -> None:
        entry = self._jobs.get(job_id)
        if not entry:
            return
        entry.status = status
        if message is not None:
            entry.message = message
        if progress is not None:
            entry.progress = progress
        if completed_at is not None:
            entry.completed_at = completed_at
        if outputs is not None:
            entry.outputs = outputs
        if error_message is not None:
            entry.error_message = error_message

    def cancel(self, job_id: str) -> bool:
        entry = self._jobs.get(job_id)
        if not entry:
            return False
        entry.abort_event.set()
        if entry.task and not entry.task.done():
            entry.task.cancel()
        return True

    def attach_task(self, job_id: str, task: asyncio.Task[Any]) -> None:
        entry = self._jobs.get(job_id)
        if entry:
            entry.task = task

    def list_all(self) -> list[ModelMatcherJobEntry]:
        return sorted(self._jobs.values(), key=lambda entry: entry.started_at, reverse=True)
