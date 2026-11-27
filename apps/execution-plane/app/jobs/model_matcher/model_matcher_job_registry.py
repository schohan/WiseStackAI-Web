"""In-memory model matcher job registry (per-process, lost on restart)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.contracts.schemas import ExecutionStatus, ModelMatcherRunOutput, ModelMatcherRunRequest
from app.jobs.job_store import JobSnapshot, JobStore, StoredJob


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
    def __init__(self, store: JobStore | None = None) -> None:
        self.store = store
        self._jobs: dict[str, ModelMatcherJobEntry] = {}

    def _publish(self, entry: ModelMatcherJobEntry) -> None:
        if self.store is None:
            return
        outputs = None
        if entry.outputs is not None:
            outputs = {"outputs": [row.model_dump(mode="json") for row in entry.outputs]}
        self.store.enqueue(
            JobSnapshot(
                job_id=entry.job_id,
                kind="model_matcher",
                status=entry.status,
                scenario_name=entry.scenario_name,
                progress=entry.progress,
                message=entry.message,
                error_message=entry.error_message,
                payload=entry.request.model_dump(mode="json") if entry.request else None,
                result=outputs,
                trace=None,
                started_at=entry.started_at,
                completed_at=entry.completed_at,
            )
        )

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
        self._publish(entry)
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
        self._publish(entry)

    def restore(self, stored: StoredJob) -> ModelMatcherJobEntry:
        existing = self._jobs.get(stored.job_id)
        if existing:
            return existing
        request = (
            ModelMatcherRunRequest.model_validate(stored.payload) if stored.payload else None
        )
        outputs = None
        if isinstance(stored.result, dict) and isinstance(stored.result.get("outputs"), list):
            outputs = [ModelMatcherRunOutput.model_validate(row) for row in stored.result["outputs"]]
        entry = ModelMatcherJobEntry(
            job_id=stored.job_id,
            status=stored.status,  # type: ignore[arg-type]
            started_at=stored.started_at,
            progress=stored.progress,
            message=stored.message,
            completed_at=stored.completed_at,
            request=request,
            scenario_name=stored.scenario_name,
            outputs=outputs,
            error_message=stored.error_message,
        )
        self._jobs[stored.job_id] = entry
        return entry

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
