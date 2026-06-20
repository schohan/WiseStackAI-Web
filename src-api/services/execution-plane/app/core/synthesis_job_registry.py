"""In-memory synthesis job registry (per-process, lost on restart)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.core.schemas import GoldenDraftSample, GoldenSynthesisRequest, SynthesisStatus


@dataclass
class SynthesisJobEntry:
    job_id: str
    status: SynthesisStatus
    started_at: datetime
    progress: float = 0.0
    message: str | None = None
    completed_at: datetime | None = None
    request: GoldenSynthesisRequest | None = None
    draft_samples: list[GoldenDraftSample] | None = None
    error_message: str | None = None
    abort_event: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[Any] | None = None


class SynthesisJobRegistry:
    def __init__(self) -> None:
        self._jobs: dict[str, SynthesisJobEntry] = {}

    def register(
        self,
        *,
        job_id: str,
        status: SynthesisStatus,
        started_at: datetime,
        request: GoldenSynthesisRequest | None = None,
        progress: float = 0.0,
    ) -> SynthesisJobEntry:
        entry = SynthesisJobEntry(
            job_id=job_id,
            status=status,
            started_at=started_at,
            request=request,
            progress=progress,
        )
        self._jobs[job_id] = entry
        return entry

    def get(self, job_id: str) -> SynthesisJobEntry | None:
        return self._jobs.get(job_id)

    def set_status(
        self,
        job_id: str,
        status: SynthesisStatus,
        *,
        message: str | None = None,
        progress: float | None = None,
        completed_at: datetime | None = None,
        draft_samples: list[GoldenDraftSample] | None = None,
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
        if draft_samples is not None:
            entry.draft_samples = draft_samples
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

    def size(self) -> int:
        return len(self._jobs)

    def list_all(self) -> list[SynthesisJobEntry]:
        return sorted(self._jobs.values(), key=lambda entry: entry.started_at, reverse=True)
