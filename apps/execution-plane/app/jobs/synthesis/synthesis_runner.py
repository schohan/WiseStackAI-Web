"""Deterministic mock synthesis runner."""

from __future__ import annotations

import asyncio
import random
from datetime import UTC, datetime

import structlog

from app.contracts.schemas import GoldenDraftSample, GoldenSynthesisRequest
from app.jobs.synthesis.case_draft import case_request, mock_cases
from app.jobs.synthesis.criteria_draft import criteria_request, mock_criteria
from app.jobs.synthesis.field_prefill import image_draft, mock_fields
from app.jobs.synthesis.qa_cases import (
    UNANSWERABLE_REFERENCE,
    assemble_context,
    plan_tasks,
    question_mix,
)
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry

MOCK_CHUNKS_PER_DOCUMENT = 8

logger = structlog.get_logger()


async def _sleep_ms(ms: int, abort_event: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(abort_event.wait(), timeout=ms / 1000)
        raise asyncio.CancelledError("synthesis aborted")
    except TimeoutError:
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

    if payload.mode == "draft_criteria":
        try:
            description, _ = criteria_request(payload)
        except ValueError as err:
            registry.set_status(
                job_id,
                "failed",
                progress=1.0,
                completed_at=datetime.now(UTC),
                error_message=str(err),
            )
            return
        registry.set_status(
            job_id,
            "ready_for_review",
            progress=1.0,
            completed_at=datetime.now(UTC),
            draft_criteria=list(mock_criteria(description)),
            message="Criteria drafted",
        )
        return

    if payload.mode == "draft_cases":
        try:
            prompt, _, _, count = case_request(payload)
        except ValueError as err:
            registry.set_status(
                job_id,
                "failed",
                progress=1.0,
                completed_at=datetime.now(UTC),
                error_message=str(err),
            )
            return
        registry.set_status(
            job_id,
            "ready_for_review",
            progress=1.0,
            completed_at=datetime.now(UTC),
            draft_samples=mock_cases(prompt, count),
            message="Cases drafted",
        )
        return

    if payload.mode == "from_images":
        fields = (options.field_schema if options else None) or []
        documents = payload.documents or []
        if not fields or not documents:
            registry.set_status(
                job_id,
                "failed",
                progress=1.0,
                completed_at=datetime.now(UTC),
                error_message="from_images needs document images and a field schema",
            )
            return
        try:
            registry.set_status(
                job_id, "generating", progress=0.4, message="Reading document images"
            )
            await _sleep_ms(120, abort_event)
        except asyncio.CancelledError:
            registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
            return
        drafts = [
            image_draft(
                payload, doc.document_id, doc.original_name, mock_fields(fields, doc.document_id)
            )
            for doc in documents
        ]
        registry.set_status(
            job_id,
            "ready_for_review",
            progress=1.0,
            completed_at=datetime.now(UTC),
            draft_samples=drafts,
            message=f"Pre-filled {len(drafts)} images",
        )
        return

    if payload.mode == "from_contexts":
        contexts = payload.contexts or []
    else:
        contexts = [
            [
                f"{doc.original_name}, section {section}: mock passage text for section {section}."
                for section in range(1, MOCK_CHUNKS_PER_DOCUMENT + 1)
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
        registry.set_status(job_id, "parsing", progress=0.1, message="Parsing sources")
        await _sleep_ms(80, abort_event)

        registry.set_status(job_id, "generating", progress=0.4, message="Generating goldens")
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
            excerpt = ctx[0][:80] if ctx else "general knowledge"

            if payload.mode == "from_documents":
                draft_samples.extend(
                    _mock_document_drafts(payload, index, contexts, source_file, include_expected)
                )
                continue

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


def _mock_document_drafts(
    payload: GoldenSynthesisRequest,
    index: int,
    documents: list[list[str]],
    source_file: str,
    include_expected: bool,
) -> list[GoldenDraftSample]:
    """Document Q&A drafts with the same mix and distractor layout as live generation."""
    options = payload.options
    rng = random.Random(f"{payload.job_id}:{index}")
    mix = question_mix(
        options.max_goldens_per_context if options else 2,
        options.unanswerable_share if options else 0.15,
        options.multi_hop_share if options else 0.2,
        len(documents[index]),
    )
    drafts: list[GoldenDraftSample] = []
    for task in plan_tasks(mix, len(documents[index]), rng):
        context, answer_chunks = assemble_context(
            task, index, documents, options.context_chunks if options else 6, rng
        )
        sections = " and ".join(f"section {i + 1}" for i in task.source_chunks)
        answerable = task.question_type != "unanswerable"
        expected = f"Mock answer drawn from {sections}." if answerable else UNANSWERABLE_REFERENCE
        drafts.append(
            GoldenDraftSample(
                input=f"({task.question_type}) What does {source_file} say in {sections}?",
                expected_output=expected if include_expected else "",
                context=context,
                source_file=source_file,
                question_type=task.question_type,
                answerable=answerable,
                answer_chunks=answer_chunks,
            )
        )
    return drafts
