"""Durable callback delivery worker."""

from __future__ import annotations

import asyncio

import structlog
from pymongo.errors import PyMongoError

from app.callbacks.control_plane_client import ControlPlaneClient
from app.jobs.job_store import JobStore

logger = structlog.get_logger()


class CallbackOutboxWorker:
    def __init__(
        self,
        *,
        store: JobStore,
        client: ControlPlaneClient,
        max_attempts: int = 8,
        poll_seconds: float = 1.0,
    ) -> None:
        self._store = store
        self._client = client
        self._max_attempts = max(1, max_attempts)
        self._poll_seconds = max(0.1, poll_seconds)

    async def deliver_ready(self) -> int:
        if not self._client.enabled:
            return 0
        delivered = 0
        for _ in range(20):
            claims = await self._store.claim_callbacks(limit=1)
            if not claims:
                break
            item = claims[0]
            try:
                await self._client.post(item.path, item.body)
            except Exception as err:  # noqa: BLE001
                delay = min(300.0, 2.0 ** min(item.attempt_count, 8))
                await self._store.fail_callback(
                    item.callback_id,
                    error=type(err).__name__,
                    retry_delay_seconds=delay,
                    max_attempts=self._max_attempts,
                )
                logger.warning(
                    "callback_delivery_failed",
                    callback_id=str(item.callback_id),
                    event_type=item.event_type,
                    attempt=item.attempt_count + 1,
                    error_type=type(err).__name__,
                )
            else:
                await self._store.complete_callback(item.callback_id)
                delivered += 1
                if self._store.metrics is not None:
                    self._store.metrics.increment(
                        "execution_plane_callback_delivered_total",
                        labels={"event": item.event_type},
                    )
        return delivered

    async def run(self, stop: asyncio.Event) -> None:
        while not stop.is_set():
            try:
                await self.deliver_ready()
            except PyMongoError as err:
                logger.warning("callback outbox unavailable", error_type=type(err).__name__)
            try:
                await asyncio.wait_for(stop.wait(), timeout=self._poll_seconds)
            except TimeoutError:
                pass
