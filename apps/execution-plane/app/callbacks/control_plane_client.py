"""Push eval status, trace, and result to the web control plane.

Poll endpoints stay. A missing control-plane URL disables these posts.
"""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import httpx
import structlog

logger = structlog.get_logger()


class ControlPlaneClient:
    def __init__(
        self,
        base_url: str,
        token: str,
        *,
        transport: httpx.AsyncBaseTransport | None = None,
    ) -> None:
        self.enabled = bool(base_url.strip())
        self._base = base_url.rstrip("/")
        self._token = token
        self._transport = transport

    async def notify_eval(self, entry: Any, *, result: bool, trace: bool) -> None:
        """Compatibility helper; durable delivery is owned by CallbackOutboxWorker."""
        if not self.enabled:
            return
        try:
            await self.post(
                f"/api/internal/benchmarks/{entry.run_id}/status",
                _status_body(entry),
            )
            if trace and entry.trace_events:
                await self.post(
                    f"/api/internal/benchmarks/{entry.run_id}/trace",
                    {
                        "events": [
                            event.model_dump(exclude_none=True) for event in entry.trace_events
                        ]
                    },
                )
            if result and entry.status == "completed" and entry.results is not None:
                body = entry.results.model_dump(exclude_none=True)
                body["job_id"] = entry.run_id
                body["status"] = "completed"
                await self.post(f"/api/internal/benchmarks/{entry.run_id}/result", body)
        except Exception as err:  # noqa: BLE001
            logger.warning("control plane callback failed", run_id=entry.run_id, err=str(err))

    async def post(self, path: str, body: dict[str, Any]) -> None:
        """Perform one callback request; the outbox owns retry policy."""
        headers = {"authorization": f"Bearer {self._token}"}
        async with httpx.AsyncClient(timeout=10, transport=self._transport) as client:
            response = await client.post(f"{self._base}{path}", json=body, headers=headers)
        if response.status_code >= 300:
            raise RuntimeError(f"callback_http_{response.status_code}")


def _status_body(entry: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "run_id": entry.run_id,
        "status": entry.status,
        "progress": entry.progress,
        "timestamp": datetime.now(UTC).isoformat(),
    }
    message = entry.error_message or entry.message
    if message:
        body["message"] = message
    return body
