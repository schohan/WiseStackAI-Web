"""In-memory trace event buffer for a single evaluation run."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

TraceEventType = Literal[
    "inference_request",
    "inference_response",
    "tool_call",
    "tool_result",
    "agent_message",
    "retry",
    "error",
    "state_update",
]


class TraceEvent(BaseModel):
    model_config = ConfigDict(extra="forbid")

    run_id: str = Field(min_length=1)
    event_type: TraceEventType
    timestamp: str
    step_id: str | None = None
    parent_step_id: str | None = None
    payload: dict[str, Any] | None = None


class TraceRecorder:
    """Buffers trace events in memory (Phase 1 poll API; callbacks in Phase 5)."""

    def __init__(self, run_id: str) -> None:
        self._run_id = run_id
        self._events: list[TraceEvent] = []

    @property
    def events(self) -> list[TraceEvent]:
        return list(self._events)

    async def record(
        self,
        *,
        event_type: TraceEventType,
        payload: dict[str, Any] | None = None,
        step_id: str | None = None,
        parent_step_id: str | None = None,
    ) -> None:
        self._events.append(
            TraceEvent(
                run_id=self._run_id,
                event_type=event_type,
                timestamp=datetime.now(UTC).isoformat(),
                step_id=step_id,
                parent_step_id=parent_step_id,
                payload=payload,
            )
        )

    async def flush(self) -> int:
        """No-op flush for Phase 1 — returns buffered count."""
        return len(self._events)

    async def close(self) -> None:
        return
