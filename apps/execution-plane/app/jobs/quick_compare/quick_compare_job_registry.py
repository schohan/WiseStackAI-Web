"""Quick Compare job registry: in memory, persisted to JobStore, pushed to the control plane.

Every state change is saved and, when callbacks are enabled, queued in the durable callback
outbox as one `status` callback. A completed job's callback carries its outputs, so the control
plane never has to poll for them.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

from app.callbacks.control_plane_client import ControlPlaneClient
from app.contracts.schemas import ExecutionStatus, QuickCompareRunOutput, QuickCompareRunRequest
from app.jobs.job_store import CallbackOutboxItem, JobSnapshot, JobStore, StoredJob


@dataclass
class QuickCompareJobEntry:
    job_id: str
    status: ExecutionStatus
    started_at: datetime
    progress: float = 0.0
    message: str | None = None
    completed_at: datetime | None = None
    request: QuickCompareRunRequest | None = None
    scenario_name: str | None = None
    outputs: list[QuickCompareRunOutput] | None = None
    error_message: str | None = None
    abort_event: asyncio.Event = field(default_factory=asyncio.Event)
    task: asyncio.Task[Any] | None = None


def quick_compare_status_body(entry: QuickCompareJobEntry) -> dict[str, object]:
    """Status fields are optional strings in the contract, so unset values are omitted."""
    body: dict[str, object] = {
        "job_id": entry.job_id,
        "status": entry.status,
        "progress": entry.progress,
        "started_at": entry.started_at.isoformat(),
    }
    if entry.message is not None:
        body["message"] = entry.message
    if entry.completed_at is not None:
        body["completed_at"] = entry.completed_at.isoformat()
    if entry.error_message is not None:
        body["error_message"] = entry.error_message
    return body


def quick_compare_callback_body(entry: QuickCompareJobEntry) -> dict[str, object]:
    """The status body, the control plane's run id, and the outputs (as GET /results returns
    them) once completed."""
    body = quick_compare_status_body(entry)
    metadata = entry.request.metadata if entry.request else None
    run_id = metadata.get("run_id") if isinstance(metadata, dict) else None
    if isinstance(run_id, str) and run_id:
        body["run_id"] = run_id
    if entry.status == "completed":
        body["outputs"] = [row.model_dump(exclude_none=True) for row in (entry.outputs or [])]
    return body


class QuickCompareJobRegistry:
    def __init__(
        self,
        store: JobStore | None = None,
        callbacks: ControlPlaneClient | None = None,
    ) -> None:
        self.store = store
        self.callbacks = callbacks
        self._jobs: dict[str, QuickCompareJobEntry] = {}

    def _notify(self, entry: QuickCompareJobEntry) -> None:
        client = self.callbacks
        if client is None or not client.enabled or self.store is None:
            return
        body = quick_compare_callback_body(entry)
        digest = hashlib.sha256(
            json.dumps(body, sort_keys=True, separators=(",", ":"), default=str).encode()
        ).hexdigest()[:20]
        self.store.enqueue_callback(
            CallbackOutboxItem(
                job_id=entry.job_id,
                event_type="quick_compare_status",
                path=f"/api/internal/quick-compare/{entry.job_id}/status",
                body=body,
                dedupe_key=f"{entry.job_id}:quick_compare_status:{digest}",
            )
        )

    def _publish(self, entry: QuickCompareJobEntry) -> None:
        if self.store is None:
            return
        self._notify(entry)
        outputs = None
        if entry.outputs is not None:
            outputs = {"outputs": [row.model_dump(mode="json") for row in entry.outputs]}
        self.store.enqueue(
            JobSnapshot(
                job_id=entry.job_id,
                kind="quick_compare",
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
        request: QuickCompareRunRequest | None = None,
        scenario_name: str | None = None,
        progress: float = 0.0,
    ) -> QuickCompareJobEntry:
        entry = QuickCompareJobEntry(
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

    def get(self, job_id: str) -> QuickCompareJobEntry | None:
        return self._jobs.get(job_id)

    def set_status(
        self,
        job_id: str,
        status: ExecutionStatus,
        *,
        message: str | None = None,
        progress: float | None = None,
        completed_at: datetime | None = None,
        outputs: list[QuickCompareRunOutput] | None = None,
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

    def restore(self, stored: StoredJob) -> QuickCompareJobEntry:
        existing = self._jobs.get(stored.job_id)
        if existing:
            return existing
        request = QuickCompareRunRequest.model_validate(stored.payload) if stored.payload else None
        outputs = None
        if isinstance(stored.result, dict) and isinstance(stored.result.get("outputs"), list):
            outputs = [
                QuickCompareRunOutput.model_validate(row) for row in stored.result["outputs"]
            ]
        entry = QuickCompareJobEntry(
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

    def list_all(self) -> list[QuickCompareJobEntry]:
        return sorted(self._jobs.values(), key=lambda entry: entry.started_at, reverse=True)
