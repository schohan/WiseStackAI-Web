"""Live OpenRouter model matcher runner with per-model partial failure."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import structlog

from app.config import Settings
from app.core.model_matcher_job_registry import ModelMatcherJobRegistry
from app.core.openrouter_chat import OpenRouterChatError, chat_completion
from app.core.schemas import ModelMatcherRunOutput, ModelMatcherRunRequest

logger = structlog.get_logger()

MODEL_MATCHER_LIVE_CONCURRENCY = 4


def failed_models_message(failed: int, total: int) -> str:
    return f"{failed} of {total} models failed"


def create_openrouter_chat_fn(
    settings: Settings,
    abort_event: asyncio.Event,
) -> Callable[[str, str, str | None], Awaitable[ModelMatcherRunOutput]]:
    async def _chat(inference_id: str, prompt: str, context: str | None) -> ModelMatcherRunOutput:
        result = await chat_completion(
            settings=settings,
            model=inference_id,
            prompt=prompt,
            context=context,
            abort_event=abort_event,
        )
        return ModelMatcherRunOutput(
            inference_id=inference_id,
            text=result.text,
            latency_ms=result.latency_ms,
            token_count=result.token_count,
            usage=result.usage,
        )

    return _chat


async def run_live_model_matcher(
    *,
    payload: ModelMatcherRunRequest,
    registry: ModelMatcherJobRegistry,
    abort_event: asyncio.Event,
    chat: Callable[[str, str, str | None], Awaitable[ModelMatcherRunOutput]],
    concurrency: int = MODEL_MATCHER_LIVE_CONCURRENCY,
) -> None:
    job_id = payload.job_id
    models = payload.models
    total = len(models)
    registry.set_status(job_id, "running", progress=0.0, message="Running models")

    outputs: list[ModelMatcherRunOutput | None] = [None] * total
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
                outputs[index] = await chat(model.inference_id, payload.prompt, payload.context)
            except asyncio.CancelledError:
                outputs[index] = ModelMatcherRunOutput(inference_id=model.inference_id, error="Cancelled")
                raise
            except OpenRouterChatError as err:
                outputs[index] = ModelMatcherRunOutput(inference_id=model.inference_id, error=str(err))
            except Exception as err:  # noqa: BLE001
                outputs[index] = ModelMatcherRunOutput(
                    inference_id=model.inference_id,
                    error=str(err) or "Model request failed",
                )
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

    resolved: list[ModelMatcherRunOutput] = [
        row
        if row is not None
        else ModelMatcherRunOutput(inference_id=model.inference_id, error="Model request failed")
        for row, model in zip(outputs, models, strict=True)
    ]
    failed = sum(1 for row in resolved if row.error or not row.text)
    succeeded = total - failed

    if succeeded == 0:
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            outputs=resolved,
            error_message=failed_models_message(failed, total),
            message="Model matcher failed",
        )
        logger.info("live model matcher failed", job_id=job_id, failed=failed, total=total)
        return

    registry.set_status(
        job_id,
        "completed",
        progress=1.0,
        completed_at=datetime.now(UTC),
        outputs=resolved,
        error_message=failed_models_message(failed, total) if failed else None,
        message="Model matcher complete",
    )
    logger.info("live model matcher complete", job_id=job_id, models=total, failed=failed)
