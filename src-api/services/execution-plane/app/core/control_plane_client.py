"""Push eval status, trace, and result to the web control plane.

Poll endpoints stay. A missing control-plane URL disables these posts.
"""

from __future__ import annotations

import asyncio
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
        if not self.enabled:
            return
        try:
            await self._post(
                f"/api/internal/evaluations/{entry.run_id}/status",
                _status_body(entry),
            )
            if trace and entry.trace_events:
                await self._post(
                    f"/api/internal/evaluations/{entry.run_id}/trace",
                    {"events": [event.model_dump(exclude_none=True) for event in entry.trace_events]},
                )
            if result and entry.status == "completed" and entry.results is not None:
                body = entry.results.model_dump(exclude_none=True)
                body["job_id"] = entry.run_id
                body["status"] = "completed"
                await self._post(f"/api/internal/evaluations/{entry.run_id}/result", body)
        except Exception as err:  # noqa: BLE001
            logger.warning("control plane callback failed", run_id=entry.run_id, err=str(err))

    async def _post(self, path: str, body: dict[str, Any]) -> None:
        headers = {"authorization": f"Bearer {self._token}"}
        last_error: object = None
        for attempt in range(3):
            try:
                async with httpx.AsyncClient(timeout=10, transport=self._transport) as client:
                    response = await client.post(f"{self._base}{path}", json=body, headers=headers)
                if response.status_code < 500 and response.status_code != 429:
                    if response.status_code >= 400:
                        logger.warning(
                            "control plane callback rejected",
                            path=path,
                            status=response.status_code,
                        )
                    return
                last_error = response.status_code
            except httpx.HTTPError as err:
                last_error = err
            if attempt < 2:
                await asyncio.sleep(0.05 * (attempt + 1))
        raise RuntimeError(f"callback failed for {path}: {last_error}")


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
