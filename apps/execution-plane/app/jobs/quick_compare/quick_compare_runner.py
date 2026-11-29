"""Deterministic mock Quick Compare runner."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import structlog

from app.contracts.schemas import (
    GeneratedAsset,
    QuickCompareRunModel,
    QuickCompareRunOutput,
    QuickCompareRunRequest,
    ProviderUsage,
)
from app.jobs.job_store import JobStore
from app.jobs.quick_compare.mock_media import media_kinds, mock_assets
from app.jobs.quick_compare.quick_compare_job_registry import QuickCompareJobRegistry
from app.jobs.quick_compare.quick_compare_live_runner import (
    failed_models_message,
    model_failure_details,
)

logger = structlog.get_logger()


def _media_phrase(kinds: list[str]) -> str:
    if len(kinds) == 1:
        return kinds[0]
    if len(kinds) == 2:
        return f"{kinds[0]} and {kinds[1]}"
    return ", ".join(kinds[:-1]) + f", and {kinds[-1]}"


def _mock_success_output(
    model: QuickCompareRunModel,
    prompt: str,
    prompt_excerpt: str,
    index: int,
) -> QuickCompareRunOutput:
    kinds = media_kinds(model.output_modalities)
    assets: list[GeneratedAsset] = mock_assets(kinds, prompt)
    wants_text = not model.output_modalities or "text" in model.output_modalities or not kinds
    if wants_text:
        text = f"Mock output from {model.inference_id}: {prompt_excerpt}"
    else:
        text = f"Mock {_media_phrase(kinds)} from {model.inference_id}: {prompt_excerpt}"
    token_count, usage = _mock_usage(prompt, text)
    return QuickCompareRunOutput(
        inference_id=model.inference_id,
        text=text,
        assets=assets or None,
        latency_ms=40 + index * 5,
        token_count=token_count,
        usage=usage,
    )


def _mock_usage(prompt: str, text: str) -> tuple[int, ProviderUsage]:
    prompt_tokens = max(1, round(len(prompt) / 4))
    completion_tokens = max(1, round(len(text) / 4))
    total_tokens = prompt_tokens + completion_tokens
    return total_tokens, ProviderUsage(
        prompt_tokens=prompt_tokens,
        completion_tokens=completion_tokens,
        total_tokens=total_tokens,
    )


async def _cached_mock_output(
    store: JobStore | None,
    job_id: str,
    inference_id: str,
) -> QuickCompareRunOutput | None:
    if store is None:
        return None
    rows = await store.list_checkpoints(job_id)
    for row in rows:
        if row.unit_key != inference_id or row.state not in {"succeeded", "failed_permanent"}:
            continue
        raw = row.payload.get("output")
        if isinstance(raw, dict):
            return QuickCompareRunOutput.model_validate(raw)
    return None


async def _sleep_ms(ms: int, abort_event: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(abort_event.wait(), timeout=ms / 1000)
        raise asyncio.CancelledError("Quick Compare aborted")
    except asyncio.TimeoutError:
        return


async def run_mock_quick_compare(
    *,
    payload: QuickCompareRunRequest,
    registry: QuickCompareJobRegistry,
    abort_event: asyncio.Event,
    scenario_name: str,
) -> None:
    job_id = payload.job_id
    models = payload.models

    if scenario_name == "fail-run":
        registry.set_status(job_id, "running", progress=0.2, message="Starting Quick Compare")
        await _sleep_ms(40, abort_event)
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message="Mock Quick Compare failed",
        )
        return

    registry.set_status(job_id, "running", progress=0.0, message="Running models")
    outputs: list[QuickCompareRunOutput] = []
    step = 1 / len(models) if models else 1
    per_model_ms = 20 if scenario_name == "success-fast" else 80
    prompt_excerpt = payload.prompt[:120]

    try:
        for index, model in enumerate(models):
            if abort_event.is_set():
                raise asyncio.CancelledError("Quick Compare aborted")
            cached = await _cached_mock_output(registry.store, job_id, model.inference_id)
            if cached is not None:
                outputs.append(cached)
            else:
                await _sleep_ms(per_model_ms, abort_event)
                if scenario_name == "all-fail" or (scenario_name == "partial-fail" and index > 0):
                    output = QuickCompareRunOutput(
                        inference_id=model.inference_id, error="Mock model failure"
                    )
                    state = "failed_permanent"
                else:
                    output = _mock_success_output(model, payload.prompt, prompt_excerpt, index)
                    state = "succeeded"
                if registry.store is not None:
                    await registry.store.commit_checkpoint(
                        job_id,
                        model.inference_id,
                        state,
                        {"output": output.model_dump(mode="json")},
                    )
                outputs.append(output)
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
            message="Quick Compare failed",
        )
        logger.error(
            "mock Quick Compare failed",
            job_id=job_id,
            models=len(models),
            errors=model_failure_details(outputs),
        )
        return

    registry.set_status(
        job_id,
        "completed",
        progress=1.0,
        completed_at=datetime.now(UTC),
        outputs=outputs,
        error_message=failed_models_message(failed, len(models)) if failed else None,
        message="Quick Compare complete",
    )
    complete_fields: dict[str, object] = {"job_id": job_id, "models": len(models)}
    if failed:
        complete_fields["failed"] = failed
        complete_fields["errors"] = model_failure_details(outputs)
    logger.info("mock Quick Compare complete", **complete_fields)
