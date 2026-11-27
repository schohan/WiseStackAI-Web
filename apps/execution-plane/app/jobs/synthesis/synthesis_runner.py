"""Deterministic mock synthesis runner."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime

import structlog

from app.contracts.schemas import GoldenDraftSample, GoldenSynthesisRequest
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry

logger = structlog.get_logger()


async def _sleep_ms(ms: int, abort_event: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(abort_event.wait(), timeout=ms / 1000)
        raise asyncio.CancelledError("synthesis aborted")
    except asyncio.TimeoutError:
        return


async def run_mock_synthesis(
    *,
    payload: GoldenSynthesisRequest,
    registry: SynthesisJobRegistry,
    abort_event: asyncio.Event,
) -> None:
    job_id = payload.job_id
    options = payload.options
    max_per_context = options.max_goldens_per_context if options else 2
    include_expected = options.include_expected_output if options else True

    if payload.mode == "from_contexts":
        contexts = payload.contexts or []
    else:
        contexts = [
            [
                f"Content extracted from {doc.original_name}.",
                f"Additional context from {doc.original_name}.",
            ]
            for doc in (payload.documents or [])
        ]

    if not contexts:
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message="No contexts or documents provided",
        )
        return

    try:
        registry.set_status(
            job_id, "parsing", progress=0.1, message="Parsing sources"
        )
        await _sleep_ms(80, abort_event)

        registry.set_status(
            job_id, "generating", progress=0.4, message="Generating goldens"
        )
        await _sleep_ms(120, abort_event)

        source_files = options.source_files if options else None
        draft_samples: list[GoldenDraftSample] = []

        for index, ctx in enumerate(contexts):
            source_file = (
                (source_files[index] if source_files and index < len(source_files) else None)
                or (
                    payload.documents[index].original_name
                    if payload.documents and index < len(payload.documents)
                    else None
                )
                or f"context-{index + 1}"
            )
            excerpt = (ctx[0][:80] if ctx else "general knowledge")

            for golden_index in range(max_per_context):
                draft_samples.append(
                    GoldenDraftSample(
                        input=f"What can you tell me about: {excerpt}? (golden {golden_index + 1})",
                        expected_output=(
                            f"Based on the provided context, here is answer {golden_index + 1} about {excerpt}."
                            if include_expected
                            else ""
                        ),
                        context=ctx,
                        source_file=source_file,
                    )
                )

        registry.set_status(
            job_id,
            "ready_for_review",
            progress=1.0,
            completed_at=datetime.now(UTC),
            draft_samples=draft_samples,
            message=f"Generated {len(draft_samples)} draft goldens",
        )
        logger.info("mock synthesis complete", job_id=job_id, count=len(draft_samples))
    except asyncio.CancelledError:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
    except Exception as err:  # noqa: BLE001
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message=str(err),
        )
        logger.error("mock synthesis failed", job_id=job_id, err=str(err))
