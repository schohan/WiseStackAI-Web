"""Eval job registry. Durable rows live in JobStore. Callbacks are optional."""

from __future__ import annotations

import asyncio
import hashlib
import json
from dataclasses import dataclass, field
from datetime import datetime
from typing import Any

import structlog

from app.callbacks.control_plane_client import ControlPlaneClient
from app.contracts.schemas import EvalSubmitPayload, ExecutionStatus, StoredJobResults
from app.jobs.evaluations.trace_recorder import TraceEvent
from app.jobs.job_store import CallbackOutboxItem, JobSnapshot, JobStore, StoredJob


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
        if client is None or not client.enabled or self.store is None:
            return
        events: list[tuple[str, str, dict[str, Any]]] = [
            ("status", f"/api/internal/evaluations/{entry.run_id}/status", _status_body(entry))
        ]
        if trace and entry.trace_events:
            # Trace payloads can include user inputs/tool arguments; callbacks receive
            # metadata only. Full traces remain protected behind the execution-plane API.
            events.append(
                (
                    "trace",
                    f"/api/internal/evaluations/{entry.run_id}/trace",
                    {
                        "events": [
                            event.model_dump(exclude={"payload"}, exclude_none=True)
                            for event in entry.trace_events
                        ]
                    },
                )
            )
        if result and entry.status == "completed" and entry.results is not None:
            body = entry.results.model_dump(exclude_none=True)
            body["job_id"] = entry.run_id
            body["status"] = "completed"
            events.append(("result", f"/api/internal/evaluations/{entry.run_id}/result", body))
        for event_type, path, body in events:
            digest = hashlib.sha256(
                json.dumps(body, sort_keys=True, separators=(",", ":")).encode()
            ).hexdigest()[:20]
            self.store.enqueue_callback(
                CallbackOutboxItem(
                    job_id=entry.run_id,
                    event_type=event_type,
                    path=path,
                    body=body,
                    dedupe_key=f"{entry.run_id}:{event_type}:{digest}",
                )
            )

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
        stored_payload = stored.payload
        if stored_payload:
            eval_config = stored_payload.get("eval_config")
            if (
                isinstance(eval_config, dict)
                and "max_retries" in eval_config
                and eval_config["max_retries"] is None
            ):
                # Older jobs persisted null for an unset retry limit.
                eval_config = eval_config.copy()
                del eval_config["max_retries"]
                stored_payload = {**stored_payload, "eval_config": eval_config}
        payload = EvalSubmitPayload.model_validate(stored_payload) if stored_payload else None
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


def _status_body(entry: JobEntry) -> dict[str, Any]:
    body: dict[str, Any] = {
        "run_id": entry.run_id,
        "status": entry.status,
        "progress": entry.progress,
    }
    message = entry.error_message or entry.message
    if message:
        body["message"] = message
    return body
