"""Deterministic mock model matcher runner."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import structlog

from app.core.model_matcher_job_registry import ModelMatcherJobRegistry
from app.core.model_matcher_live_runner import failed_models_message
from app.core.schemas import ModelMatcherRunOutput, ModelMatcherRunRequest, ProviderUsage

logger = structlog.get_logger()


def _mock_usage(prompt: str, text: str) -> tuple[int, ProviderUsage]:
    prompt_tokens = max(1, round(len(prompt) / 4))
    completion_tokens = max(1, round(len(text) / 4))
    total_tokens = prompt_tokens + completion_tokens
    return total_tokens, ProviderUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
    )


async def _sleep_ms(ms: int, abort_event: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(abort_event.wait(), timeout=ms / 1000)
        raise asyncio.CancelledError("model matcher aborted")
    except asyncio.TimeoutError:
        return


async def run_mock_model_matcher(
    *,
    payload: ModelMatcherRunRequest,
    registry: ModelMatcherJobRegistry,
    abort_event: asyncio.Event,
    scenario_name: str,
) -> None:
    job_id = payload.job_id
    models = payload.models

    if scenario_name == "fail-run":
        registry.set_status(job_id, "running", progress=0.2, message="Starting model matcher")
        await _sleep_ms(40, abort_event)
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message="Mock model matcher failed",
        )
        return

    registry.set_status(job_id, "running", progress=0.0, message="Running models")
    outputs: list[ModelMatcherRunOutput] = []
    step = 1 / len(models) if models else 1
    per_model_ms = 20 if scenario_name == "success-fast" else 80
    prompt_excerpt = payload.prompt[:120]

    try:
        for index, model in enumerate(models):
            if abort_event.is_set():
                raise asyncio.CancelledError("model matcher aborted")
            await _sleep_ms(per_model_ms, abort_event)
            if scenario_name == "all-fail" or (scenario_name == "partial-fail" and index > 0):
                outputs.append(
                    ModelMatcherRunOutput(inference_id=model.inference_id, error="Mock model failure")
                )
            else:
                text = f"Mock output from {model.inference_id}: {prompt_excerpt}"
                token_count, usage = _mock_usage(payload.prompt, text)
                outputs.append(
                    ModelMatcherRunOutput(
                        inference_id=model.inference_id,
                        text=text,
                        latency_ms=40 + index * 5,
                        token_count=token_count,
                        usage=usage,
                    )
                )
            registry.set_status(
                job_id,
                "running",
                progress=min(1.0, (index + 1) * step),
                message=f"Completed {index + 1}/{len(models)}",
            )
    except asyncio.CancelledError:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
        return

    failed = sum(1 for row in outputs if row.error or not row.text)
    succeeded = len(models) - failed
    if succeeded == 0:
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            outputs=outputs,
            error_message=failed_models_message(failed, len(models)),
            message="Model matcher failed",
        )
        logger.info("mock model matcher failed", job_id=job_id, models=len(models))
        return

    registry.set_status(
        job_id,
        "completed",
        progress=1.0,
        completed_at=datetime.now(UTC),
        outputs=outputs,
        error_message=failed_models_message(failed, len(models)) if failed else None,
        message="Model matcher complete",
    )
    logger.info("mock model matcher complete", job_id=job_id, models=len(models))
