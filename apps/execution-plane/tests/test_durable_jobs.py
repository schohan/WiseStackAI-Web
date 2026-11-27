"""Job store, resume, live inference, and secret redaction."""

from __future__ import annotations

import asyncio
import time
from datetime import UTC, datetime

import httpx
import pytest
from httpx import AsyncClient

from app.config import Settings
from app.contracts.schemas import EvalSubmitPayload, GoldenSynthesisRequest, ModelMeta
from app.jobs.evaluations.evaluation_runtime import EvaluationRuntime
from app.jobs.evaluations.job_registry import JobRegistry
from app.jobs.job_store import CallbackOutboxItem, JobSnapshot, JobStore
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
from app.jobs.synthesis.synthesis_live_runner import run_live_synthesis
from app.providers.inference_client import (
    InferenceResponse,
    MockInferenceClient,
    ProviderInferenceClient,
)
from tests.conftest import AUTH_HEADERS, eval_submit_body, runtime_submit_body


def _store(mongo_job_uri: str, *, owner: str, seal_key: str | None = None) -> JobStore:
    return JobStore(
        mongo_job_uri,
        seal_key=seal_key,
        owner=owner,
        lease_seconds=60,
    )


class _CountingInference:
    def __init__(self) -> None:
        self.calls = 0
        self._inner = MockInferenceClient(run_id="run_resume")

    async def infer(self, *, record, model, run_index):  # type: ignore[no-untyped-def]
        self.calls += 1
        return await self._inner.infer(record=record, model=model, run_index=run_index)


@pytest.mark.asyncio
async def test_second_worker_does_not_take_a_live_lease(mongo_job_uri: str) -> None:
    owner_a = _store(mongo_job_uri, owner="worker-a")
    await owner_a.setup()
    registry = JobRegistry(owner_a)
    payload = EvalSubmitPayload.model_validate(
        runtime_submit_body("run_lease", sample_count=1, model_count=1)
    )
    registry.register(
        run_id="run_lease",
        status="queued",
        started_at=datetime.now(UTC),
        scenario_name="runtime",
        payload=payload,
    )
    await owner_a.drain()

    owner_b = JobStore(
        owner_a.database_url,
        seal_key=None,
        owner="worker-b",
        lease_seconds=60,
    )
    await owner_b.setup()
    try:
        assert await owner_b.claim_resumable() == []
        assert await owner_a.claim_resumable() == []
        await owner_a.release_owner()
        owner_c = _store(mongo_job_uri, owner="worker-c")
        await owner_c.setup()
        try:
            claims = await asyncio.gather(owner_b.claim_resumable(), owner_c.claim_resumable())
            assert [job.job_id for group in claims for job in group] == ["run_lease"]
        finally:
            await owner_c.close()
    finally:
        await owner_b.close()
        await owner_a.close()


@pytest.mark.asyncio
async def test_large_job_content_round_trips_and_is_replaced(mongo_job_uri: str) -> None:
    store = _store(mongo_job_uri, owner="worker")
    await store.setup()
    try:
        result = {"output": "x" * (17 * 1024 * 1024)}
        started_at = datetime.now(UTC)
        store.enqueue(
            JobSnapshot(
                "large",
                "eval",
                "completed",
                None,
                1,
                None,
                None,
                None,
                result,
                None,
                started_at,
                started_at,
            )
        )
        await store.drain()
        stored = await store.get_job("large")
        assert stored is not None
        assert stored.result == result
        assert await store._database["job_content.files"].count_documents({}) == 1

        store.enqueue(
            JobSnapshot(
                "large",
                "eval",
                "completed",
                None,
                1,
                None,
                None,
                None,
                {"output": "small"},
                None,
                started_at,
                started_at,
            )
        )
        await store.drain()
        stored = await store.get_job("large")
        assert stored is not None
        assert stored.result == {"output": "small"}
        assert await store._database["job_content.chunks"].count_documents({}) == 0
    finally:
        await store.close()


@pytest.mark.asyncio
async def test_callback_claim_recovers_after_worker_lease_expires(mongo_job_uri: str) -> None:
    first = _store(mongo_job_uri, owner="first")
    second = _store(mongo_job_uri, owner="second")
    await first.setup()
    await second.setup()
    try:
        item = CallbackOutboxItem("job", "status", "/status", {"status": "running"}, "status-key")
        first.enqueue_callback(item)
        first.enqueue_callback(item)
        await first.drain()
        claims = await asyncio.gather(first.claim_callbacks(), second.claim_callbacks())
        assert sum(map(len, claims)) == 1
        owner, replacement = (first, second) if claims[0] else (second, first)
        callback = (claims[0] or claims[1])[0]

        await first._callbacks.update_one(
            {"_id": callback.callback_id}, {"$set": {"available_at": datetime.now(UTC)}}
        )
        reclaimed = await replacement.claim_callbacks()
        assert [item.callback_id for item in reclaimed] == [callback.callback_id]
        await owner.complete_callback(callback.callback_id)
        await replacement.fail_callback(
            callback.callback_id,
            error="request failed",
            retry_delay_seconds=0,
            max_attempts=1,
        )
        assert await first.replay_dead_letters(job_id="job") == 1
        [replayed] = await first.claim_callbacks()
        assert replayed.attempt_count == 0
        assert replayed.body == item.body
    finally:
        await second.close()
        await first.close()


@pytest.mark.asyncio
async def test_api_keys_are_sealed_and_checkpoint_rows_survive_resubmit(mongo_job_uri: str) -> None:
    store = _store(mongo_job_uri, owner="worker-a", seal_key="test-seal")
    await store.setup()
    try:
        registry = JobRegistry(store)
        body = runtime_submit_body("run_seal", sample_count=1, model_count=1)
        body["models"][0]["api_key"] = "sk-live-secret"
        payload = EvalSubmitPayload.model_validate(body)
        registry.register(
            run_id="run_seal",
            status="running",
            started_at=datetime.now(UTC),
            scenario_name="runtime",
            payload=payload,
        )
        await store.commit_checkpoint("run_seal", "0:model_0:0", "succeeded", {"kept": True})
        await store.drain()
        raw = await store.raw_payload_json("run_seal")
        assert raw is not None
        assert "sk-live-secret" not in raw
        assert "fernet:" in raw
        loaded = await store.get_job("run_seal")
        assert loaded is not None
        assert loaded.payload is not None
        assert loaded.payload["models"][0]["api_key"] == "sk-live-secret"

        registry.register(
            run_id="run_seal",
            status="running",
            started_at=datetime.now(UTC),
            scenario_name="runtime",
            payload=payload,
        )
        await store.drain()
        rows = await store.list_checkpoints("run_seal")
        assert rows[0].payload == {"kept": True}
    finally:
        await store.close()


@pytest.mark.asyncio
async def test_runtime_resumes_after_a_committed_unit(mongo_job_uri: str) -> None:
    store = _store(mongo_job_uri, owner="worker-a")
    await store.setup()
    try:
        registry = JobRegistry(store)
        payload = EvalSubmitPayload.model_validate(
            runtime_submit_body("run_resume", sample_count=2, model_count=1)
        )
        entry = registry.register(
            run_id="run_resume",
            status="queued",
            started_at=datetime.now(UTC),
            scenario_name="runtime",
            payload=payload,
        )
        await store.commit_checkpoint(
            "run_resume",
            "0:model_0:0",
            "succeeded",
            {
                "result": {
                    "model_id": "model_0",
                    "sample_index": 0,
                    "run_index": 0,
                    "input": "Question 0?",
                    "expected_output": "Answer 0",
                    "actual_output": "already done",
                    "scores": {"task_success_rate": 1.0},
                    "latency_ms": 1,
                    "token_count": 2,
                    "cost": 0.0,
                },
                "trace": [],
            },
        )
        counter = _CountingInference()
        runtime = EvaluationRuntime(
            payload=payload,
            registry=registry,
            abort_event=entry.abort_event,
            inference=counter,
            store=store,
        )
        stored = await runtime.run()
        assert counter.calls == 1
        assert stored is not None
        outputs = {row.sample_index: row.actual_output for row in stored.results}
        assert outputs[0] == "already done"
        assert 1 in outputs
    finally:
        await store.close()


@pytest.mark.asyncio
async def test_provider_client_uses_the_injected_transport() -> None:
    seen: dict[str, object] = {}

    async def transport(
        url: str, json_body: dict, headers: dict, timeout_s: float
    ) -> httpx.Response:
        del url, headers, timeout_s
        seen["model"] = json_body["model"]
        seen["temperature"] = json_body.get("temperature")
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": "four"}}],
                "usage": {
                    "prompt_tokens": 2,
                    "completion_tokens": 1,
                    "total_tokens": 3,
                    "cost": 0.02,
                },
            },
        )

    settings = Settings(inference_mode="live", openrouter_api_key="sk-test")
    client = ProviderInferenceClient(
        settings,
        inference_settings={"temperature": 0.2, "max_tokens": 32},
        transport=transport,
    )
    response = await client.infer(
        record=__import__(
            "app.jobs.evaluations.dataset_normalizer", fromlist=["NormalizedRecord"]
        ).NormalizedRecord(index=0, input="2+2", expected_output="4"),
        model=ModelMeta(
            model_id="mongo-id",
            display_name="GPT",
            provider_id="openai",
            inference_id="openai/gpt-4o-mini",
            api_key="sk-model",
            adapter="openrouter",
        ),
        run_index=0,
    )
    assert isinstance(response, InferenceResponse)
    assert response.text == "four"
    assert response.cost == 0.02
    assert seen["model"] == "openai/gpt-4o-mini"
    assert seen["temperature"] == 0.2


@pytest.mark.asyncio
async def test_synthesis_resume_does_not_download_or_call_again(mongo_job_uri: str) -> None:
    store = _store(mongo_job_uri, owner="worker-a", seal_key="test-seal")
    await store.setup()
    counts = {"download": 0, "chat": 0}

    async def fetch(url: str) -> tuple[int, bytes, str | None]:
        del url
        counts["download"] += 1
        return 200, b"Water freezes at zero.", "text/plain"

    class _Chat:
        async def complete(self, **_kwargs):  # type: ignore[no-untyped-def]
            counts["chat"] += 1
            return InferenceResponse(
                text='[{"input":"When does water freeze?","expected_output":"At zero."}]',
                tool_calls=[],
                latency_ms=1,
                token_count=4,
                cost=0.0,
            )

    payload = GoldenSynthesisRequest.model_validate(
        {
            "job_id": "syn_1",
            "organization_id": "org_fixture",
            "mode": "from_documents",
            "provider": "deepeval",
            "documents": [
                {
                    "document_id": "doc_1",
                    "original_name": "notes.txt",
                    "mime_type": "text/plain",
                    "download_url": "https://files.example/notes.txt",
                }
            ],
            "model": {
                "inference_id": "openai/gpt-4o-mini",
                "api_key": "sk-test",
                "adapter": "openrouter",
            },
        }
    )
    registry = SynthesisJobRegistry(store)
    registry.register(
        job_id="syn_1",
        status="queued",
        started_at=datetime.now(UTC),
        request=payload,
        scenario_name="live",
    )
    settings = Settings(synthesis_mode="live", job_seal_key="test-seal")
    try:
        await run_live_synthesis(
            payload=payload,
            registry=registry,
            abort_event=asyncio.Event(),
            settings=settings,
            store=store,
            fetch=fetch,
            client=_Chat(),  # type: ignore[arg-type]
        )
        assert counts == {"download": 1, "chat": 1}
        await run_live_synthesis(
            payload=payload,
            registry=registry,
            abort_event=asyncio.Event(),
            settings=settings,
            store=store,
            fetch=fetch,
            client=_Chat(),  # type: ignore[arg-type]
        )
        assert counts == {"download": 1, "chat": 1}
        assert registry.get("syn_1") is not None
        assert registry.get("syn_1").status == "ready_for_review"  # type: ignore[union-attr]
    finally:
        await store.close()


@pytest.mark.asyncio
async def test_admin_detail_hides_api_keys(client: AsyncClient) -> None:
    job_id = f"run_redact_{int(time.time() * 1000)}"
    body = eval_submit_body(job_id)
    body["models"][0]["api_key"] = "sk-admin-secret"
    submit = await client.post("/evals/run", headers=AUTH_HEADERS, json=body)
    assert submit.status_code == 202
    deadline = time.monotonic() + 5
    while time.monotonic() < deadline:
        status = await client.get(f"/evals/{job_id}/status", headers=AUTH_HEADERS)
        if status.json().get("status") in {"completed", "failed", "cancelled"}:
            break
        await asyncio.sleep(0.05)
    detail = await client.get(f"/admin/jobs/evals/{job_id}", headers=AUTH_HEADERS)
    assert detail.status_code == 200
    assert "sk-admin-secret" not in detail.text
