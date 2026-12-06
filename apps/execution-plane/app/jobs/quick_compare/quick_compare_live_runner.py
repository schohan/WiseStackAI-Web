"""Live OpenRouter Quick Compare runner with per-model partial failure."""

from __future__ import annotations

import asyncio
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import structlog

from app.config import Settings
from app.contracts.schemas import GeneratedAsset, QuickCompareRunOutput, QuickCompareRunRequest
from app.jobs.job_store import JobStore
from app.jobs.quick_compare.quick_compare_job_registry import QuickCompareJobRegistry
from app.providers.openrouter_chat import OpenRouterChatError, chat_completion, mime_from_image_url
from app.jobs.benchmarks.case_files import CaseFileCache, CaseFileRef, FileFetch

logger = structlog.get_logger()

QUICK_COMPARE_LIVE_CONCURRENCY = 4


def failed_models_message(failed: int, total: int) -> str:
    return f"{failed} of {total} models failed"


# Keep this text identical to PROVIDER_ACCOUNT_LIMIT_MESSAGE in
# src/lib/shared/provider-account-failure.ts.
PROVIDER_ACCOUNT_LIMIT_MESSAGE = (
    "WiseStackAI could not complete this request because of an internal account issue. "
    "This is not a problem with your billing. Please contact customer service at support@wisestackai.com."
)

_PROVIDER_ACCOUNT_LIMIT = re.compile(
    r"requires more credits|can only afford|fewer max_tokens|key limit exceeded|"
    r"monthly limit|payment required|\b402\b|openrouter\.ai|provider account",
    re.IGNORECASE,
)


def is_provider_account_limit(message: str | None) -> bool:
    """WiseStackAI's provider key is out of credits or tokens, not the customer's balance."""
    if not message:
        return False
    text = message.strip()
    if text == PROVIDER_ACCOUNT_LIMIT_MESSAGE:
        return True
    return bool(_PROVIDER_ACCOUNT_LIMIT.search(text))


def _produced_output(row: QuickCompareRunOutput) -> bool:
    return bool((row.text or "").strip()) or bool(row.assets)


def published_error_message(outputs: list[QuickCompareRunOutput]) -> str | None:
    failed = [row for row in outputs if row.error or not _produced_output(row)]
    if not failed:
        return None
    # A partial run still says how many models failed. The model card carries
    # the customer-service text. When every model failed for this reason, that
    # text replaces the count so the page does not look like a generic crash.
    if len(failed) == len(outputs) and all(
        row.error and is_provider_account_limit(row.error) for row in failed
    ):
        return PROVIDER_ACCOUNT_LIMIT_MESSAGE
    return failed_models_message(len(failed), len(outputs))


def published_outputs(outputs: list[QuickCompareRunOutput]) -> list[QuickCompareRunOutput]:
    published: list[QuickCompareRunOutput] = []
    for row in outputs:
        if row.error and is_provider_account_limit(row.error):
            published.append(row.model_copy(update={"error": PROVIDER_ACCOUNT_LIMIT_MESSAGE}))
        else:
            published.append(row)
    return published


_LONG_SECRET = re.compile(r"[0-9a-fA-F]{32,}")


def model_failure_details(outputs: list[QuickCompareRunOutput]) -> list[dict[str, str]]:
    """Provider errors for the log line. Long hex tokens are redacted."""
    details: list[dict[str, str]] = []
    for row in outputs:
        if row.error or not row.text:
            message = _LONG_SECRET.sub("[redacted]", row.error or "empty response")
            details.append({"inference_id": row.inference_id, "error": message[:500]})
    return details


def _native_model_id(inference_id: str, adapter: str | None, provider_slug: str | None) -> str:
    if not adapter or adapter == "openrouter":
        return inference_id
    prefix = f"{provider_slug}/" if provider_slug else ""
    if prefix and inference_id.startswith(prefix):
        return inference_id[len(prefix) :]
    slash = inference_id.find("/")
    if slash > 0:
        return inference_id[slash + 1 :]
    return inference_id


def _chat_url(adapter: str | None, api_base_url: str | None, fallback: str) -> str:
    if not api_base_url or not api_base_url.strip():
        return fallback
    base = api_base_url.strip().rstrip("/")
    if base.endswith("/chat/completions") or base.endswith("/messages"):
        return base
    if adapter == "anthropic":
        return f"{base}/messages"
    return f"{base}/chat/completions"


def create_openrouter_chat_fn(
    settings: Settings,
    abort_event: asyncio.Event,
    *,
    models: list | None = None,
    attachments: list | None = None,
    file_fetch: FileFetch | None = None,
) -> Callable[[str, str, str | None], Awaitable[QuickCompareRunOutput]]:
    by_id = {model.inference_id: model for model in models or []}
    # The attached file is fetched once and sent to every model.
    files = [CaseFileRef(name=item.name, mime_type=item.mime_type, url=item.url) for item in attachments or []]
    cache = CaseFileCache(file_fetch)

    async def _chat(inference_id: str, prompt: str, context: str | None) -> QuickCompareRunOutput:
        model = by_id.get(inference_id)
        adapter = getattr(model, "adapter", None) or "openrouter"
        request_key = getattr(model, "api_key", None)
        if request_key:
            api_key = request_key
        elif adapter == "openrouter":
            api_key = settings.openrouter_api_key
        else:
            api_key = ""
        wants_image = bool(model and model.output_modalities == ["image"])
        result = await chat_completion(
            settings=settings,
            model=_native_model_id(inference_id, adapter, getattr(model, "provider_slug", None)),
            prompt=prompt,
            context=context,
            abort_event=abort_event,
            api_key=api_key,
            chat_url=_chat_url(adapter, getattr(model, "api_base_url", None), settings.openrouter_chat_url),
            allow_plain_model_id=adapter == "openai-compatible",
            anthropic=adapter == "anthropic",
            modalities=["image"] if wants_image else None,
            attachments=await cache.parts_for(files) if files else None,
            hosting_only=getattr(model, "hosting_only", None) if adapter == "openrouter" else None,
        )
        assets = [
            GeneratedAsset(
                kind="image",
                url=url,
                mime_type=mime_from_image_url(url),
                alt=prompt[:120] or None,
            )
            for url in result.images
        ] or None
        return QuickCompareRunOutput(
            inference_id=inference_id,
            text=result.text or None,
            assets=assets,
            latency_ms=result.latency_ms,
            token_count=result.token_count,
            usage=result.usage,
        )

    return _chat


def _permanent_status(status: int | None) -> bool:
    return status is not None and 400 <= status < 500 and status != 429


async def _run_quick_compare_model(
    *,
    store: JobStore | None,
    job_id: str,
    inference_id: str,
    prompt: str,
    context: str | None,
    chat: Callable[[str, str, str | None], Awaitable[QuickCompareRunOutput]],
    max_attempts: int,
    abort_event: asyncio.Event,
) -> QuickCompareRunOutput:
    attempt = 1
    if store is not None:
        checkpoint = await store.begin_attempt(job_id, inference_id)
        if checkpoint.state == "succeeded":
            return QuickCompareRunOutput.model_validate(checkpoint.payload["output"])
        if checkpoint.state == "failed_permanent":
            raw = checkpoint.payload.get("output")
            if isinstance(raw, dict):
                return QuickCompareRunOutput.model_validate(raw)
            return QuickCompareRunOutput(
                inference_id=inference_id,
                error=str(checkpoint.payload.get("error") or "Model request failed"),
            )
        attempt = checkpoint.attempt_count
        if attempt > max_attempts:
            output = QuickCompareRunOutput(
                inference_id=inference_id,
                error="attempt_budget_exceeded",
            )
            await store.commit_checkpoint(
                job_id,
                inference_id,
                "failed_permanent",
                {"output": output.model_dump(mode="json")},
            )
            return output

    while attempt <= max_attempts:
        if abort_event.is_set():
            raise asyncio.CancelledError
        try:
            output = await chat(inference_id, prompt, context)
        except OpenRouterChatError as err:
            permanent = _permanent_status(err.status)
            if permanent or attempt >= max_attempts:
                output = QuickCompareRunOutput(inference_id=inference_id, error=str(err))
                if store is not None:
                    await store.commit_checkpoint(
                        job_id,
                        inference_id,
                        "failed_permanent",
                        {"output": output.model_dump(mode="json")},
                    )
                return output
            attempt += 1
            if store is not None:
                checkpoint = await store.begin_attempt(job_id, inference_id)
                attempt = max(attempt, checkpoint.attempt_count)
            continue
        except Exception as err:  # noqa: BLE001
            output = QuickCompareRunOutput(
                inference_id=inference_id,
                error=str(err) or "Model request failed",
            )
            if store is not None:
                await store.commit_checkpoint(
                    job_id,
                    inference_id,
                    "failed_permanent",
                    {"output": output.model_dump(mode="json")},
                )
            return output
        if store is not None:
            await store.commit_checkpoint(
                job_id,
                inference_id,
                "succeeded",
                {"output": output.model_dump(mode="json")},
            )
        return output

    output = QuickCompareRunOutput(inference_id=inference_id, error="attempt_budget_exceeded")
    if store is not None:
        await store.commit_checkpoint(
            job_id,
            inference_id,
            "failed_permanent",
            {"output": output.model_dump(mode="json")},
        )
    return output


async def run_live_quick_compare(
    *,
    payload: QuickCompareRunRequest,
    registry: QuickCompareJobRegistry,
    abort_event: asyncio.Event,
    chat: Callable[[str, str, str | None], Awaitable[QuickCompareRunOutput]],
    concurrency: int = QUICK_COMPARE_LIVE_CONCURRENCY,
    max_attempts: int = 3,
) -> None:
    job_id = payload.job_id
    models = payload.models
    total = len(models)
    registry.set_status(job_id, "running", progress=0.0, message="Running models")

    outputs: list[QuickCompareRunOutput | None] = [None] * total
    finished = 0
    lock = asyncio.Lock()
    next_index = 0

    async def worker() -> None:
        nonlocal next_index, finished
        while True:
            if abort_event.is_set():
                return
            async with lock:
                index = next_index
                next_index += 1
            if index >= total:
                return
            model = models[index]
            try:
                outputs[index] = await _run_quick_compare_model(
                    store=registry.store,
                    job_id=job_id,
                    inference_id=model.inference_id,
                    prompt=payload.prompt,
                    context=payload.context,
                    chat=chat,
                    max_attempts=max_attempts,
                    abort_event=abort_event,
                )
            except asyncio.CancelledError:
                outputs[index] = QuickCompareRunOutput(inference_id=model.inference_id, error="Cancelled")
                raise
            async with lock:
                finished += 1
                done = finished
            if not abort_event.is_set():
                registry.set_status(
                    job_id,
                    "running",
                    progress=min(1.0, done / total),
                    message=f"Completed {done}/{total}",
                )

    workers = [asyncio.create_task(worker()) for _ in range(max(1, min(concurrency, total)))]
    try:
        await asyncio.gather(*workers)
    except asyncio.CancelledError:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
        return

    if abort_event.is_set():
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
        return

    resolved: list[QuickCompareRunOutput] = [
        row
        if row is not None
        else QuickCompareRunOutput(inference_id=model.inference_id, error="Model request failed")
        for row, model in zip(outputs, models, strict=True)
    ]
    failed = sum(1 for row in resolved if row.error or not row.text)
    succeeded = total - failed
    error_message = published_error_message(resolved)
    customer_outputs = published_outputs(resolved)

    if succeeded == 0:
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            outputs=customer_outputs,
            error_message=error_message,
            message="Quick Compare failed",
        )
        logger.error(
            "live Quick Compare failed",
            job_id=job_id,
            failed=failed,
            total=total,
            errors=model_failure_details(resolved),
        )
        return

    registry.set_status(
        job_id,
        "completed",
        progress=1.0,
        completed_at=datetime.now(UTC),
        outputs=customer_outputs,
        error_message=error_message,
        message="Quick Compare complete",
    )
    complete_fields: dict[str, object] = {"job_id": job_id, "models": total, "failed": failed}
    if failed:
        complete_fields["errors"] = model_failure_details(resolved)
    logger.info("live Quick Compare complete", **complete_fields)
