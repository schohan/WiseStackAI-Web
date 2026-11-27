"""Durable MongoDB jobs and unit checkpoints for the execution plane."""

from __future__ import annotations

import asyncio
import json
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any

import structlog
from bson import BSON, ObjectId
from gridfs import AsyncGridFSBucket
from gridfs.errors import CorruptGridFile, NoFile
from pymongo import AsyncMongoClient, IndexModel, ReturnDocument, timeout
from pymongo.asynchronous.collection import AsyncCollection
from pymongo.errors import ConfigurationError, DuplicateKeyError, PyMongoError
from pymongo.write_concern import WriteConcern

from app.jobs.evaluations.metrics import RunMetrics
from app.jobs.secrets import fernet_for, seal_secrets, strip_secrets, unseal_secrets

logger = structlog.get_logger()

ACTIVE_STATUSES = frozenset({"queued", "running", "parsing", "generating"})
TERMINAL_STATUSES = frozenset({"completed", "failed", "cancelled", "ready_for_review"})
# Keep indexed metadata and the update command safely below MongoDB's 16 MiB limit.
INLINE_CONTENT_BYTES = 8 * 1024 * 1024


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
    callback_id: ObjectId
    job_id: str
    event_type: str
    path: str
    body: dict[str, Any]
    state: str
    attempt_count: int
    available_at: datetime
    last_error: str | None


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
        if lease_seconds < 1:
            raise ValueError("EXEC_JOB_LEASE_SECONDS must be positive")
        self.lease_seconds = lease_seconds
        self._metrics = metrics
        self._fernet = fernet_for(seal_key)
        if not database_url.startswith(("mongodb://", "mongodb+srv://")):
            raise ValueError("EXEC_JOB_DATABASE_URL must be a MongoDB URI")
        self._client: AsyncMongoClient[dict[str, Any]] = AsyncMongoClient(
            database_url,
            tz_aware=True,
            appname="wisestack-execution-plane",
            serverSelectionTimeoutMS=5000,
            timeoutMS=30000,
        )
        try:
            database = self._client.get_default_database(write_concern=WriteConcern(w="majority"))
        except ConfigurationError as err:
            raise ValueError("EXEC_JOB_DATABASE_URL must include a database name") from err
        self._database = database
        self._content = AsyncGridFSBucket(database, bucket_name="job_content")
        self._jobs = database["jobs"]
        self._checkpoints = database["checkpoints"]
        self._callbacks = database["callback_outbox"]
        self._queue: asyncio.Queue[JobSnapshot | CallbackOutboxItem | None] = asyncio.Queue()
        self._writer: asyncio.Task[None] | None = None

    async def setup(self) -> None:
        try:
            await self.ping()
            await self._jobs.create_indexes(
                [
                    IndexModel("kind"),
                    IndexModel([("status", 1), ("lease_expires_at", 1)]),
                    IndexModel([("lease_owner", 1), ("status", 1)]),
                ]
            )
            await self._checkpoints.create_index([("job_id", 1), ("unit_key", 1)], unique=True)
            await self._callbacks.create_indexes(
                [
                    IndexModel("dedupe_key", unique=True),
                    IndexModel([("state", 1), ("available_at", 1), ("_id", 1)]),
                    IndexModel([("state", 1), ("job_id", 1)]),
                ]
            )
        except BaseException:
            await self._client.close()
            raise
        self._writer = asyncio.create_task(self._write_loop())

    async def ping(self) -> None:
        with timeout(2):
            await self._database.command("ping")

    async def close(self) -> None:
        try:
            await self.drain()
            if self._writer is not None:
                await self._queue.put(None)
                await self._writer
                self._writer = None
            await self.release_owner()
        finally:
            await self._client.close()

    def enqueue(self, snapshot: JobSnapshot) -> None:
        if self._writer is None:
            return
        self._queue.put_nowait(snapshot)

    def enqueue_callback(self, item: CallbackOutboxItem) -> None:
        """Queue a callback for persistence before it is delivered."""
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
                logger.error("job persist failed", error_type=type(err).__name__)
            finally:
                self._queue.task_done()

    async def _pack_content(self, content: dict[str, Any]) -> dict[str, Any]:
        encoded = BSON.encode(content)
        if len(encoded) <= INLINE_CONTENT_BYTES:
            return {"content": content, "content_file": None}
        file_id = await self._content.upload_from_stream("job-content.bson", encoded)
        return {"content": None, "content_file": file_id}

    async def _read_content(
        self, collection: AsyncCollection[dict[str, Any]], doc: dict[str, Any]
    ) -> dict[str, Any]:
        while doc["content_file"] is not None:
            file_id = doc["content_file"]
            try:
                async with await self._content.open_download_stream(file_id) as stream:
                    return BSON(await stream.read()).decode()
            except (CorruptGridFile, NoFile):
                # A writer may have replaced the document and removed its old file.
                current = await collection.find_one({"_id": doc["_id"]})
                if current is None or current["content_file"] == file_id:
                    raise
                doc.update(current)
        return doc["content"]

    async def _delete_content(self, doc: dict[str, Any] | None) -> None:
        if doc is None or doc["content_file"] is None:
            return
        try:
            await self._content.delete(doc["content_file"])
        except PyMongoError as err:
            logger.warning("job content cleanup failed", error_type=type(err).__name__)

    async def _save_snapshot(self, snapshot: JobSnapshot) -> None:
        terminal = snapshot.status in TERMINAL_STATUSES
        payload = snapshot.payload
        if payload is not None:
            if terminal:
                payload = strip_secrets(payload)
            payload = seal_secrets(payload, self._fernet)
        content = await self._pack_content(
            {"payload": payload, "result": snapshot.result, "trace": snapshot.trace}
        )
        now = datetime.now(UTC)
        try:
            previous = await self._jobs.find_one_and_update(
                {"_id": snapshot.job_id, "lease_owner": {"$in": [self.owner, None]}},
                {
                    "$set": {
                        "kind": snapshot.kind,
                        "status": snapshot.status,
                        "scenario_name": snapshot.scenario_name,
                        "progress": snapshot.progress,
                        "message": snapshot.message,
                        "error_message": snapshot.error_message,
                        **content,
                        "started_at": snapshot.started_at,
                        "completed_at": snapshot.completed_at,
                        "lease_owner": None if terminal else self.owner,
                        "lease_expires_at": (
                            None if terminal else now + timedelta(seconds=self.lease_seconds)
                        ),
                        "updated_at": now,
                    }
                },
                upsert=True,
                projection={"status": 1, "content_file": 1},
            )
        except DuplicateKeyError:
            await self._delete_content(content)
            logger.warning("job snapshot rejected by lease owner", job_id=snapshot.job_id)
            return
        await self._delete_content(previous)
        if self._metrics is not None:
            self._metrics.record(
                kind=snapshot.kind,
                previous=previous["status"] if previous else None,
                status=snapshot.status,
                started_at=snapshot.started_at,
                completed_at=snapshot.completed_at,
            )

    async def _save_callback(self, item: CallbackOutboxItem) -> None:
        now = datetime.now(UTC)
        content = await self._pack_content({"body": item.body})
        result = await self._callbacks.update_one(
            {"dedupe_key": item.dedupe_key},
            {
                "$setOnInsert": {
                    "job_id": item.job_id,
                    "event_type": item.event_type,
                    "path": item.path,
                    **content,
                    "state": "pending",
                    "attempt_count": 0,
                    "available_at": now,
                    "last_error": None,
                    "updated_at": now,
                }
            },
            upsert=True,
        )
        if result.upserted_id is None:
            await self._delete_content(content)
        elif self._metrics is not None:
            self._metrics.increment(
                "execution_plane_callback_enqueued_total", labels={"event": item.event_type}
            )

    async def _to_job(self, doc: dict[str, Any]) -> StoredJob:
        content = await self._read_content(self._jobs, doc)
        payload = content["payload"]
        return StoredJob(
            job_id=doc["_id"],
            kind=doc["kind"],
            status=doc["status"],
            scenario_name=doc["scenario_name"],
            progress=doc["progress"],
            message=doc["message"],
            error_message=doc["error_message"],
            payload=unseal_secrets(payload, self._fernet) if payload is not None else None,
            result=content["result"],
            trace=content["trace"],
            started_at=doc["started_at"],
            completed_at=doc["completed_at"],
            lease_owner=doc["lease_owner"],
            lease_expires_at=doc["lease_expires_at"],
        )

    async def get_job(self, job_id: str) -> StoredJob | None:
        doc = await self._jobs.find_one({"_id": job_id})
        return await self._to_job(doc) if doc is not None else None

    async def list_jobs(self, kind: str | None = None) -> list[StoredJob]:
        query = {"kind": kind} if kind is not None else {}
        return [await self._to_job(doc) async for doc in self._jobs.find(query)]

    async def raw_payload_json(self, job_id: str) -> str | None:
        doc = await self._jobs.find_one({"_id": job_id}, {"content": 1, "content_file": 1})
        if doc is None:
            return None
        payload = (await self._read_content(self._jobs, doc))["payload"]
        return json.dumps(payload) if payload is not None else None

    async def claim_resumable(self) -> list[StoredJob]:
        now = datetime.now(UTC)
        eligible = {
            "status": {"$in": list(ACTIVE_STATUSES)},
            "lease_owner": {"$ne": self.owner},
            "$or": [
                {"lease_owner": None},
                {"lease_expires_at": {"$lte": now}},
            ],
        }
        claimed: list[StoredJob] = []
        async for candidate in self._jobs.find(eligible, {"status": 1}):
            queued = candidate["status"] == "queued"
            doc = await self._jobs.find_one_and_update(
                {**eligible, "_id": candidate["_id"], "status": candidate["status"]},
                {
                    "$set": {
                        "lease_owner": self.owner,
                        "lease_expires_at": datetime.now(UTC)
                        + timedelta(seconds=self.lease_seconds),
                        "updated_at": now,
                        "status": "running" if queued else candidate["status"],
                    }
                },
                return_document=ReturnDocument.AFTER,
            )
            if doc is not None:
                job = await self._to_job(doc)
                claimed.append(job)
                if queued and self._metrics is not None:
                    self._metrics.observe(
                        "execution_plane_queue_age_seconds",
                        max(0.0, (now - job.started_at).total_seconds()),
                        labels={"kind": job.kind},
                    )
        return claimed

    @property
    def metrics(self) -> RunMetrics | None:
        return self._metrics

    async def report_stuck_jobs(self) -> list[StoredJob]:
        query = {
            "status": {"$in": list(ACTIVE_STATUSES)},
            "lease_owner": {"$ne": self.owner},
            "lease_expires_at": {"$lt": datetime.now(UTC)},
        }
        jobs = [await self._to_job(doc) async for doc in self._jobs.find(query)]
        if self._metrics is not None:
            for job in jobs:
                self._metrics.increment(
                    "execution_plane_stuck_jobs_total",
                    labels={"kind": job.kind, "status": job.status},
                )
        return jobs

    async def heartbeat(self) -> None:
        now = datetime.now(UTC)
        await self._jobs.update_many(
            {"lease_owner": self.owner, "status": {"$in": list(ACTIVE_STATUSES)}},
            {
                "$set": {
                    "lease_expires_at": now + timedelta(seconds=self.lease_seconds),
                    "updated_at": now,
                }
            },
        )

    async def release_owner(self) -> None:
        now = datetime.now(UTC)
        await self._jobs.update_many(
            {"lease_owner": self.owner, "status": {"$in": list(ACTIVE_STATUSES)}},
            {"$set": {"lease_expires_at": now, "updated_at": now}},
        )

    async def claim_callbacks(self, *, limit: int = 20) -> list[StoredCallback]:
        claimed = []
        for _ in range(limit):
            now = datetime.now(UTC)
            doc = await self._callbacks.find_one_and_update(
                {"state": {"$in": ["pending", "delivering"]}, "available_at": {"$lte": now}},
                {
                    "$set": {
                        "state": "delivering",
                        "lease_owner": self.owner,
                        "available_at": now + timedelta(seconds=max(60, self.lease_seconds)),
                        "updated_at": now,
                    }
                },
                sort=[("available_at", 1), ("_id", 1)],
                return_document=ReturnDocument.AFTER,
            )
            if doc is None:
                break
            claimed.append(
                StoredCallback(
                    callback_id=doc["_id"],
                    job_id=doc["job_id"],
                    event_type=doc["event_type"],
                    path=doc["path"],
                    body=(await self._read_content(self._callbacks, doc))["body"],
                    state=doc["state"],
                    attempt_count=doc["attempt_count"],
                    available_at=doc["available_at"],
                    last_error=doc["last_error"],
                )
            )
        return claimed

    async def complete_callback(self, callback_id: ObjectId) -> None:
        await self._callbacks.update_one(
            {"_id": callback_id, "state": "delivering", "lease_owner": self.owner},
            {
                "$set": {"state": "delivered", "updated_at": datetime.now(UTC)},
                "$unset": {"lease_owner": ""},
            },
        )

    async def fail_callback(
        self, callback_id: ObjectId, *, error: str, retry_delay_seconds: float, max_attempts: int
    ) -> None:
        now = datetime.now(UTC)
        doc = await self._callbacks.find_one_and_update(
            {"_id": callback_id, "state": "delivering", "lease_owner": self.owner},
            [
                {
                    "$set": {
                        "attempt_count": {"$add": ["$attempt_count", 1]},
                        "last_error": {"$literal": " ".join(error.split())[:300]},
                        "updated_at": now,
                        "available_at": now + timedelta(seconds=retry_delay_seconds),
                    }
                },
                {
                    "$set": {
                        "state": {
                            "$cond": [
                                {"$gte": ["$attempt_count", max_attempts]},
                                "dead_letter",
                                "pending",
                            ]
                        }
                    }
                },
                {"$unset": "lease_owner"},
            ],
            return_document=ReturnDocument.AFTER,
            projection={"state": 1, "event_type": 1},
        )
        if doc is not None and self._metrics is not None:
            outcome = "dead_letter" if doc["state"] == "dead_letter" else "retries"
            self._metrics.increment(
                f"execution_plane_callback_{outcome}_total", labels={"event": doc["event_type"]}
            )

    async def replay_dead_letters(self, *, job_id: str | None = None) -> int:
        now = datetime.now(UTC)
        query = {"state": "dead_letter"}
        if job_id is not None:
            query["job_id"] = job_id
        result = await self._callbacks.update_many(
            query,
            {
                "$set": {
                    "state": "pending",
                    "attempt_count": 0,
                    "last_error": None,
                    "available_at": now,
                    "updated_at": now,
                }
            },
        )
        return result.modified_count

    async def _to_checkpoint(self, doc: dict[str, Any]) -> StoredCheckpoint:
        content = await self._read_content(self._checkpoints, doc)
        return StoredCheckpoint(
            job_id=doc["job_id"],
            unit_key=doc["unit_key"],
            state=doc["state"],
            attempt_count=doc["attempt_count"],
            payload=(content or {}).get("payload", {}),
        )

    async def list_checkpoints(self, job_id: str) -> list[StoredCheckpoint]:
        return [
            await self._to_checkpoint(doc)
            async for doc in self._checkpoints.find({"job_id": job_id})
        ]

    async def clear_checkpoints(self, job_id: str) -> None:
        """Drop cached model outputs so a replacement run calls the models again."""
        async for doc in self._checkpoints.find({"job_id": job_id}, {"content_file": 1}):
            previous = await self._checkpoints.find_one_and_delete(
                {"_id": doc["_id"]}, projection={"content_file": 1}
            )
            await self._delete_content(previous)

    async def begin_attempt(self, job_id: str, unit_key: str) -> StoredCheckpoint:
        finished = {"$in": ["$state", ["succeeded", "failed_permanent"]]}
        doc = await self._checkpoints.find_one_and_update(
            {"job_id": job_id, "unit_key": unit_key},
            [
                {
                    "$set": {
                        "state": {"$cond": [finished, "$state", "in_progress"]},
                        "attempt_count": {
                            "$cond": [
                                finished,
                                "$attempt_count",
                                {"$add": [{"$ifNull": ["$attempt_count", 0]}, 1]},
                            ]
                        },
                        "content": {"$ifNull": ["$content", {}]},
                        "content_file": {"$ifNull": ["$content_file", None]},
                        "updated_at": {"$cond": [finished, "$updated_at", "$$NOW"]},
                    }
                }
            ],
            upsert=True,
            return_document=ReturnDocument.AFTER,
        )
        assert doc is not None
        return await self._to_checkpoint(doc)

    async def commit_checkpoint(
        self, job_id: str, unit_key: str, state: str, payload: dict[str, Any]
    ) -> None:
        content = await self._pack_content({"payload": payload})
        previous = await self._checkpoints.find_one_and_update(
            {"job_id": job_id, "unit_key": unit_key},
            {
                "$set": {"state": state, **content, "updated_at": datetime.now(UTC)},
                "$setOnInsert": {"attempt_count": 1},
            },
            upsert=True,
            projection={"content_file": 1},
        )
        await self._delete_content(previous)
