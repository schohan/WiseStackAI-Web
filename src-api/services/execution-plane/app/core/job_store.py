"""Durable job rows and unit checkpoints for the execution plane."""

from __future__ import annotations

import asyncio
import json
import os
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from sqlalchemy import DateTime, Float, Integer, String, Text, delete, select, text, update
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.core.metrics import RunMetrics
from app.core.secrets import fernet_for, seal_secrets, strip_secrets, unseal_secrets

logger = structlog.get_logger()

ACTIVE_STATUSES = frozenset({"queued", "running", "parsing", "generating"})
TERMINAL_STATUSES = frozenset({"completed", "failed", "cancelled", "ready_for_review"})


class Base(DeclarativeBase):
    pass


class JobRow(Base):
    __tablename__ = "jobs"

    job_id: Mapped[str] = mapped_column(String, primary_key=True)
    kind: Mapped[str] = mapped_column(String, index=True)
    status: Mapped[str] = mapped_column(String, index=True)
    scenario_name: Mapped[str | None] = mapped_column(String, nullable=True)
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    payload_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    result_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    trace_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    started_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    lease_owner: Mapped[str | None] = mapped_column(String, nullable=True)
    lease_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CheckpointRow(Base):
    __tablename__ = "checkpoints"

    job_id: Mapped[str] = mapped_column(String, primary_key=True)
    unit_key: Mapped[str] = mapped_column(String, primary_key=True)
    state: Mapped[str] = mapped_column(String)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0)
    payload_json: Mapped[str] = mapped_column(Text, default="{}")
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class CallbackOutboxRow(Base):
    __tablename__ = "callback_outbox"

    callback_id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    dedupe_key: Mapped[str] = mapped_column(String, unique=True, index=True)
    job_id: Mapped[str] = mapped_column(String, index=True)
    event_type: Mapped[str] = mapped_column(String)
    path: Mapped[str] = mapped_column(String)
    body_json: Mapped[str] = mapped_column(Text)
    state: Mapped[str] = mapped_column(String, index=True, default="pending")
    attempt_count: Mapped[int] = mapped_column(Integer, default=0)
    available_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    last_error: Mapped[str | None] = mapped_column(String, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))


@dataclass
class JobSnapshot:
    job_id: str
    kind: str
    status: str
    scenario_name: str | None
    progress: float
    message: str | None
    error_message: str | None
    payload: dict[str, Any] | None
    result: dict[str, Any] | list[Any] | None
    trace: list[dict[str, Any]] | None
    started_at: datetime
    completed_at: datetime | None


@dataclass
class StoredJob:
    job_id: str
    kind: str
    status: str
    scenario_name: str | None
    progress: float
    message: str | None
    error_message: str | None
    payload: dict[str, Any] | None
    result: Any
    trace: list[dict[str, Any]] | None
    started_at: datetime
    completed_at: datetime | None
    lease_owner: str | None
    lease_expires_at: datetime | None


@dataclass
class StoredCheckpoint:
    job_id: str
    unit_key: str
    state: str
    attempt_count: int
    payload: dict[str, Any]


@dataclass
class CallbackOutboxItem:
    job_id: str
    event_type: str
    path: str
    body: dict[str, Any]
    dedupe_key: str


@dataclass
class StoredCallback:
    callback_id: int
    job_id: str
    event_type: str
    path: str
    body: dict[str, Any]
    state: str
    attempt_count: int
    available_at: datetime
    last_error: str | None


def _aware(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def _sqlite_path(url: str) -> str | None:
    marker = ":///"
    if marker not in url:
        return None
    path = url.split(marker, 1)[1]
    if path in {":memory:", ""} or path.startswith("file:"):
        return None
    return path


def _dumps(value: Any) -> str | None:
    if value is None:
        return None
    return json.dumps(value)


def _loads(raw: str | None) -> Any:
    if not raw:
        return None
    return json.loads(raw)


class JobStore:
    def __init__(
        self,
        database_url: str,
        *,
        seal_key: str | None,
        owner: str,
        lease_seconds: int = 60,
        metrics: RunMetrics | None = None,
    ) -> None:
        self.database_url = database_url
        self.owner = owner
        self.lease_seconds = lease_seconds
        self._metrics = metrics
        self._fernet = fernet_for(seal_key)
        self._engine = create_async_engine(database_url)
        self._sessions = async_sessionmaker(self._engine, expire_on_commit=False)
        self._queue: asyncio.Queue[JobSnapshot | CallbackOutboxItem | None] = asyncio.Queue()
        self._writer: asyncio.Task[None] | None = None

    async def setup(self) -> None:
        path = _sqlite_path(self.database_url)
        if path:
            parent = os.path.dirname(path)
            if parent:
                os.makedirs(parent, exist_ok=True)
        async with self._engine.begin() as conn:
            if self.database_url.startswith("sqlite"):
                await conn.exec_driver_sql("PRAGMA journal_mode=WAL")
                await conn.exec_driver_sql("PRAGMA busy_timeout=5000")
            await conn.run_sync(Base.metadata.create_all)
        self._writer = asyncio.create_task(self._write_loop())

    async def ping(self) -> None:
        async with self._engine.connect() as conn:
            await conn.execute(text("SELECT 1"))

    async def close(self) -> None:
        await self.release_owner()
        await self.drain()
        if self._writer is not None:
            await self._queue.put(None)
            await self._writer
            self._writer = None
        await self._engine.dispose()

    def enqueue(self, snapshot: JobSnapshot) -> None:
        if self._writer is None:
            return
        self._queue.put_nowait(snapshot)

    def enqueue_callback(self, item: CallbackOutboxItem) -> None:
        """Queue a callback for transactional persistence before it is delivered."""
        if self._writer is not None:
            self._queue.put_nowait(item)

    async def drain(self) -> None:
        if self._writer is None:
            return
        await self._queue.join()

    async def _write_loop(self) -> None:
        while True:
            snapshot = await self._queue.get()
            try:
                if snapshot is None:
                    return
                if isinstance(snapshot, CallbackOutboxItem):
                    await self._save_callback(snapshot)
                else:
                    await self._save_snapshot(snapshot)
            except Exception as err:  # noqa: BLE001
                logger.error("job persist failed", err=str(err))
            finally:
                self._queue.task_done()

    async def _save_snapshot(self, snapshot: JobSnapshot) -> None:
        payload = snapshot.payload
        terminal = snapshot.status in TERMINAL_STATUSES
        if terminal and payload is not None:
            payload = strip_secrets(payload)
        if payload is not None:
            payload = seal_secrets(payload, self._fernet)
        now = datetime.now(UTC)
        expires = now + timedelta(seconds=self.lease_seconds)
        async with self._sessions() as session:
            row = await session.get(JobRow, snapshot.job_id)
            previous_status = None if row is None else row.status
            if row is None:
                row = JobRow(
                    job_id=snapshot.job_id,
                    kind=snapshot.kind,
                    status=snapshot.status,
                    scenario_name=snapshot.scenario_name,
                    progress=snapshot.progress,
                    message=snapshot.message,
                    error_message=snapshot.error_message,
                    payload_json=_dumps(payload),
                    result_json=_dumps(snapshot.result),
                    trace_json=_dumps(snapshot.trace),
                    started_at=_aware(snapshot.started_at) or now,
                    completed_at=_aware(snapshot.completed_at),
                    lease_owner=None if terminal else self.owner,
                    lease_expires_at=None if terminal else expires,
                    updated_at=now,
                )
                session.add(row)
            else:
                row.kind = snapshot.kind
                row.status = snapshot.status
                row.scenario_name = snapshot.scenario_name
                row.progress = snapshot.progress
                row.message = snapshot.message
                row.error_message = snapshot.error_message
                row.payload_json = _dumps(payload)
                row.result_json = _dumps(snapshot.result)
                row.trace_json = _dumps(snapshot.trace)
                row.started_at = _aware(snapshot.started_at) or row.started_at
                row.completed_at = _aware(snapshot.completed_at)
                row.updated_at = now
                if terminal:
                    row.lease_owner = None
                    row.lease_expires_at = None
                else:
                    row.lease_owner = self.owner
                    row.lease_expires_at = expires
            await session.commit()
        if self._metrics is not None:
            self._metrics.record(
                kind=snapshot.kind,
                previous=previous_status,
                status=snapshot.status,
                started_at=_aware(snapshot.started_at),
                completed_at=_aware(snapshot.completed_at),
            )

    async def _save_callback(self, item: CallbackOutboxItem) -> None:
        now = datetime.now(UTC)
        async with self._sessions() as session:
            existing = (
                await session.execute(
                    select(CallbackOutboxRow).where(CallbackOutboxRow.dedupe_key == item.dedupe_key)
                )
            ).scalar_one_or_none()
            if existing is None:
                session.add(
                    CallbackOutboxRow(
                        dedupe_key=item.dedupe_key,
                        job_id=item.job_id,
                        event_type=item.event_type,
                        path=item.path,
                        body_json=_dumps(item.body) or "{}",
                        state="pending",
                        attempt_count=0,
                        available_at=now,
                        created_at=now,
                        updated_at=now,
                    )
                )
                if self._metrics is not None:
                    self._metrics.increment(
                        "execution_plane_callback_enqueued_total", labels={"event": item.event_type}
                    )
            await session.commit()

    def _to_job(self, row: JobRow) -> StoredJob:
        payload = _loads(row.payload_json)
        if isinstance(payload, dict):
            payload = unseal_secrets(payload, self._fernet)
        elif payload is not None:
            payload = None
        result = _loads(row.result_json)
        trace = _loads(row.trace_json)
        return StoredJob(
            job_id=row.job_id,
            kind=row.kind,
            status=row.status,
            scenario_name=row.scenario_name,
            progress=row.progress,
            message=row.message,
            error_message=row.error_message,
            payload=payload if isinstance(payload, dict) else None,
            result=result,
            trace=trace if isinstance(trace, list) else None,
            started_at=_aware(row.started_at) or datetime.now(UTC),
            completed_at=_aware(row.completed_at),
            lease_owner=row.lease_owner,
            lease_expires_at=_aware(row.lease_expires_at),
        )

    async def get_job(self, job_id: str) -> StoredJob | None:
        async with self._sessions() as session:
            row = await session.get(JobRow, job_id)
            if row is None:
                return None
            return self._to_job(row)

    async def list_jobs(self, kind: str | None = None) -> list[StoredJob]:
        async with self._sessions() as session:
            stmt = select(JobRow)
            if kind is not None:
                stmt = stmt.where(JobRow.kind == kind)
            rows = (await session.execute(stmt)).scalars().all()
        return [self._to_job(row) for row in rows]

    async def raw_payload_json(self, job_id: str) -> str | None:
        async with self._sessions() as session:
            row = await session.get(JobRow, job_id)
            if row is None:
                return None
            return row.payload_json

    async def claim_resumable(self) -> list[StoredJob]:
        now = datetime.now(UTC)
        expires = now + timedelta(seconds=self.lease_seconds)
        async with self._sessions() as session:
            stmt = select(JobRow).where(JobRow.status.in_(tuple(ACTIVE_STATUSES)))
            if session.bind is not None and session.bind.dialect.name == "postgresql":
                stmt = stmt.with_for_update(skip_locked=True)
            rows = (await session.execute(stmt)).scalars().all()
            claimed: list[JobRow] = []
            for row in rows:
                lease_expires = _aware(row.lease_expires_at)
                held = (
                    row.lease_owner
                    and row.lease_owner != self.owner
                    and lease_expires is not None
                    and lease_expires > now
                )
                if held:
                    continue
                row.lease_owner = self.owner
                row.lease_expires_at = expires
                row.updated_at = now
                if row.status == "queued":
                    row.status = "running"
                    if self._metrics is not None:
                        self._metrics.observe(
                            "execution_plane_queue_age_seconds",
                            max(0.0, (now - (_aware(row.started_at) or now)).total_seconds()),
                            labels={"kind": row.kind},
                        )
                claimed.append(row)
            await session.commit()
            return [self._to_job(row) for row in claimed]

    @property
    def metrics(self) -> RunMetrics | None:
        return self._metrics

    async def report_stuck_jobs(self) -> list[StoredJob]:
        """Return active jobs whose lease has expired for operational reporting."""
        now = datetime.now(UTC)
        async with self._sessions() as session:
            rows = (
                await session.execute(
                    select(JobRow).where(
                        JobRow.status.in_(tuple(ACTIVE_STATUSES)),
                        JobRow.lease_expires_at.is_not(None),
                        JobRow.lease_expires_at < now,
                    )
                )
            ).scalars().all()
        jobs = [self._to_job(row) for row in rows]
        if self._metrics is not None:
            for job in jobs:
                self._metrics.increment(
                    "execution_plane_stuck_jobs_total", labels={"kind": job.kind, "status": job.status}
                )
        return jobs

    async def heartbeat(self) -> None:
        now = datetime.now(UTC)
        expires = now + timedelta(seconds=self.lease_seconds)
        async with self._sessions() as session:
            await session.execute(
                update(JobRow)
                .where(
                    JobRow.lease_owner == self.owner,
                    JobRow.status.in_(tuple(ACTIVE_STATUSES)),
                )
                .values(lease_expires_at=expires, updated_at=now)
            )
            await session.commit()

    async def release_owner(self) -> None:
        now = datetime.now(UTC)
        async with self._sessions() as session:
            await session.execute(
                update(JobRow)
                .where(
                    JobRow.lease_owner == self.owner,
                    JobRow.status.in_(tuple(ACTIVE_STATUSES)),
                )
                .values(lease_expires_at=now, updated_at=now)
            )
            await session.commit()

    @staticmethod
    def _to_callback(row: CallbackOutboxRow) -> StoredCallback:
        body = _loads(row.body_json)
        return StoredCallback(
            callback_id=row.callback_id,
            job_id=row.job_id,
            event_type=row.event_type,
            path=row.path,
            body=body if isinstance(body, dict) else {},
            state=row.state,
            attempt_count=row.attempt_count,
            available_at=_aware(row.available_at) or datetime.now(UTC),
            last_error=row.last_error,
        )

    async def claim_callbacks(self, *, limit: int = 20) -> list[StoredCallback]:
        now = datetime.now(UTC)
        async with self._sessions() as session:
            rows = (
                await session.execute(
                    select(CallbackOutboxRow)
                    .where(
                        CallbackOutboxRow.state == "pending",
                        CallbackOutboxRow.available_at <= now,
                    )
                    .order_by(CallbackOutboxRow.callback_id)
                    .limit(limit)
                )
            ).scalars().all()
            for row in rows:
                row.state = "delivering"
                row.updated_at = now
            await session.commit()
            return [self._to_callback(row) for row in rows]

    async def complete_callback(self, callback_id: int) -> None:
        async with self._sessions() as session:
            row = await session.get(CallbackOutboxRow, callback_id)
            if row is not None:
                row.state = "delivered"
                row.updated_at = datetime.now(UTC)
            await session.commit()

    async def fail_callback(
        self, callback_id: int, *, error: str, retry_delay_seconds: float, max_attempts: int
    ) -> None:
        now = datetime.now(UTC)
        safe_error = " ".join(error.split())[:300]
        async with self._sessions() as session:
            row = await session.get(CallbackOutboxRow, callback_id)
            if row is None:
                return
            row.attempt_count += 1
            row.last_error = safe_error
            row.updated_at = now
            if row.attempt_count >= max_attempts:
                row.state = "dead_letter"
                if self._metrics is not None:
                    self._metrics.increment(
                        "execution_plane_callback_dead_letter_total",
                        labels={"event": row.event_type},
                    )
            else:
                row.state = "pending"
                row.available_at = now + timedelta(seconds=retry_delay_seconds)
                if self._metrics is not None:
                    self._metrics.increment(
                        "execution_plane_callback_retries_total", labels={"event": row.event_type}
                    )
            await session.commit()

    async def replay_dead_letters(self, *, job_id: str | None = None) -> int:
        now = datetime.now(UTC)
        async with self._sessions() as session:
            stmt = update(CallbackOutboxRow).where(CallbackOutboxRow.state == "dead_letter")
            if job_id is not None:
                stmt = stmt.where(CallbackOutboxRow.job_id == job_id)
            result = await session.execute(
                stmt.values(state="pending", attempt_count=0, last_error=None, available_at=now, updated_at=now)
            )
            await session.commit()
            return int(result.rowcount or 0)

    async def reset_stuck_callbacks(self) -> int:
        """Recover delivery claims left by a process that crashed mid-request."""
        now = datetime.now(UTC)
        async with self._sessions() as session:
            result = await session.execute(
                update(CallbackOutboxRow)
                .where(CallbackOutboxRow.state == "delivering")
                .values(state="pending", available_at=now, updated_at=now)
            )
            await session.commit()
            return int(result.rowcount or 0)

    def _to_checkpoint(self, row: CheckpointRow) -> StoredCheckpoint:
        payload = _loads(row.payload_json)
        return StoredCheckpoint(
            job_id=row.job_id,
            unit_key=row.unit_key,
            state=row.state,
            attempt_count=row.attempt_count,
            payload=payload if isinstance(payload, dict) else {},
        )

    async def list_checkpoints(self, job_id: str) -> list[StoredCheckpoint]:
        async with self._sessions() as session:
            stmt = select(CheckpointRow).where(CheckpointRow.job_id == job_id)
            rows = (await session.execute(stmt)).scalars().all()
        return [self._to_checkpoint(row) for row in rows]

    async def clear_checkpoints(self, job_id: str) -> None:
        """Drop cached model outputs so a replacement run calls the models again."""
        async with self._sessions() as session:
            await session.execute(delete(CheckpointRow).where(CheckpointRow.job_id == job_id))
            await session.commit()

    async def begin_attempt(self, job_id: str, unit_key: str) -> StoredCheckpoint:
        now = datetime.now(UTC)
        async with self._sessions() as session:
            row = await session.get(CheckpointRow, (job_id, unit_key))
            if row is not None and row.state in {"succeeded", "failed_permanent"}:
                return self._to_checkpoint(row)
            if row is None:
                row = CheckpointRow(
                    job_id=job_id,
                    unit_key=unit_key,
                    state="in_progress",
                    attempt_count=1,
                    payload_json="{}",
                    updated_at=now,
                )
                session.add(row)
            else:
                row.attempt_count += 1
                row.state = "in_progress"
                row.updated_at = now
            await session.commit()
            return self._to_checkpoint(row)

    async def commit_checkpoint(
        self,
        job_id: str,
        unit_key: str,
        state: str,
        payload: dict[str, Any],
    ) -> None:
        now = datetime.now(UTC)
        async with self._sessions() as session:
            row = await session.get(CheckpointRow, (job_id, unit_key))
            if row is None:
                row = CheckpointRow(
                    job_id=job_id,
                    unit_key=unit_key,
                    state=state,
                    attempt_count=1,
                    payload_json=_dumps(payload) or "{}",
                    updated_at=now,
                )
                session.add(row)
            else:
                row.state = state
                row.payload_json = _dumps(payload) or "{}"
                row.updated_at = now
            await session.commit()
