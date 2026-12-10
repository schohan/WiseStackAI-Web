"""In-memory synthesis job registry (per-process, lost on restart)."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.contracts.schemas import GoldenDraftSample, GoldenSynthesisRequest, SynthesisStatus
from app.jobs.job_store import JobSnapshot, JobStore, StoredJob


@dataclass
class SynthesisJobEntry:
    job_id: str
    status: SynthesisStatus
    started_at: datetime
    progress: float = 0.0
    message: str | None = None
    completed_at: datetime | None = None
    request: GoldenSynthesisRequest | None = None
    scenario_name: str = "mock"
    draft_samples: list[GoldenDraftSample] | None = None
    # draft_criteria jobs: the drafted criteria, and no samples.
    draft_criteria: list[str] | None = None
    error_message: str | None = None
    abort_event: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[Any] | None = None


class SynthesisJobRegistry:
    def __init__(self, store: JobStore | None = None) -> None:
        self.store = store
        self._jobs: dict[str, SynthesisJobEntry] = {}

    def _publish(self, entry: SynthesisJobEntry) -> None:
        if self.store is None:
            return
        drafts: dict[str, Any] | None = None
        if entry.draft_samples is not None:
            drafts = {
                "draft_samples": [sample.model_dump(mode="json") for sample in entry.draft_samples]
            }
        if entry.draft_criteria is not None:
            drafts = {**(drafts or {}), "draft_criteria": list(entry.draft_criteria)}
        self.store.enqueue(
            JobSnapshot(
                job_id=entry.job_id,
                kind="synthesis",
                status=entry.status,
                scenario_name=entry.scenario_name,
                progress=entry.progress,
                message=entry.message,
                error_message=entry.error_message,
                payload=entry.request.model_dump(mode="json") if entry.request else None,
                result=drafts,
                trace=None,
                started_at=entry.started_at,
                completed_at=entry.completed_at,
            )
        )

    def register(
        self,
        *,
        job_id: str,
        status: SynthesisStatus,
        started_at: datetime,
        request: GoldenSynthesisRequest | None = None,
        scenario_name: str = "mock",
        progress: float = 0.0,
    ) -> SynthesisJobEntry:
        entry = SynthesisJobEntry(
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
        draft_criteria: list[str] | None = None,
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
        if draft_criteria is not None:
            entry.draft_criteria = draft_criteria
        if error_message is not None:
            entry.error_message = error_message
        self._publish(entry)

    def restore(self, stored: StoredJob) -> SynthesisJobEntry:
        existing = self._jobs.get(stored.job_id)
        if existing:
            return existing
        request = GoldenSynthesisRequest.model_validate(stored.payload) if stored.payload else None
        drafts = None
        if isinstance(stored.result, dict) and isinstance(stored.result.get("draft_samples"), list):
            drafts = [
                GoldenDraftSample.model_validate(row) for row in stored.result["draft_samples"]
            ]
        criteria = None
        if isinstance(stored.result, dict) and isinstance(
            stored.result.get("draft_criteria"), list
        ):
            criteria = [item for item in stored.result["draft_criteria"] if isinstance(item, str)]
        entry = SynthesisJobEntry(
            job_id=stored.job_id,
            status=stored.status,  # type: ignore[arg-type]
            started_at=stored.started_at,
            progress=stored.progress,
            message=stored.message,
            completed_at=stored.completed_at,
            request=request,
            scenario_name=stored.scenario_name or "mock",
            draft_samples=drafts,
            draft_criteria=criteria,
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

    def size(self) -> int:
        return len(self._jobs)

    def list_all(self) -> list[SynthesisJobEntry]:
        return sorted(self._jobs.values(), key=lambda entry: entry.started_at, reverse=True)
