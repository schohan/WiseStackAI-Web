"""Live golden synthesis. Generates draft rows with the provider chat client."""

from __future__ import annotations

import asyncio
import json
import random
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import httpx
import structlog

from app.config import Settings
from app.contracts.schemas import GoldenDraftSample, GoldenSynthesisRequest
from app.jobs.benchmarks.case_files import FileFetch
from app.jobs.job_store import JobStore
from app.jobs.synthesis.case_draft import case_prompt, case_request, parse_cases
from app.jobs.synthesis.criteria_draft import criteria_prompt, criteria_request, parse_criteria
from app.jobs.synthesis.field_prefill import prefill_images
from app.jobs.synthesis.qa_cases import (
    UNANSWERABLE_REFERENCE,
    assemble_context,
    chunk_text,
    plan_tasks,
    question_mix,
    task_prompt,
)
from app.jobs.synthesis.synthesis_job_registry import SynthesisJobRegistry
from app.providers.document_text import extract_text
from app.providers.inference_client import InferenceError, ProviderInferenceClient

logger = structlog.get_logger()

DocumentFetch = Callable[[str], Awaitable[tuple[int, bytes, str | None]]]


async def default_document_fetch(url: str) -> tuple[int, bytes, str | None]:
    async with httpx.AsyncClient(timeout=60) as client:
        response = await client.get(url)
        return response.status_code, response.content, response.headers.get("content-type")


def parse_goldens(text: str, limit: int) -> list[dict[str, str]]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    parsed = json.loads(cleaned)
    rows = parsed.get("goldens") if isinstance(parsed, dict) else parsed
    if not isinstance(rows, list):
        # Bad model output, not a caller bug: callers catch ValueError.
        raise ValueError("model response was not a JSON list")  # noqa: TRY004
    goldens: list[dict[str, str]] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        question = row.get("input")
        answer = row.get("expected_output")
        if isinstance(question, str) and question.strip() and isinstance(answer, str):
            goldens.append({"input": question.strip(), "expected_output": answer.strip()})
        if len(goldens) >= limit:
            break
    if not goldens:
        raise ValueError("model response contained no goldens")
    return goldens


def _samples_from_checkpoint(payload: dict[str, object]) -> list[GoldenDraftSample]:
    raw = payload.get("draft_samples")
    if not isinstance(raw, list):
        return []
    return [GoldenDraftSample.model_validate(row) for row in raw]


async def run_live_synthesis(
    *,
    payload: GoldenSynthesisRequest,
    registry: SynthesisJobRegistry,
    abort_event: asyncio.Event,
    settings: Settings,
    store: JobStore | None,
    fetch: DocumentFetch | None = None,
    client: ProviderInferenceClient | None = None,
    max_attempts: int = 3,
    file_fetch: FileFetch | None = None,
) -> None:
    job_id = payload.job_id
    if payload.model is None:
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message="model_required",
            message="Synthesis model is required for live mode",
        )
        return

    options = payload.options
    max_per_context = options.max_goldens_per_context if options else 2
    include_expected = options.include_expected_output if options else True
    context_chunks = options.context_chunks if options else 6
    unanswerable_share = options.unanswerable_share if options else 0.15
    multi_hop_share = options.multi_hop_share if options else 0.2
    chat = client or ProviderInferenceClient(settings)
    download = fetch or default_document_fetch
    checkpoints = {}
    if store is not None:
        checkpoints = {row.unit_key: row for row in await store.list_checkpoints(job_id)}

    try:
        if payload.mode == "draft_criteria":
            description, task_label = criteria_request(payload)
            registry.set_status(job_id, "generating", progress=0.3, message="Drafting criteria")
            criteria: tuple[str, ...] = ()
            for attempt in range(1, max_attempts + 1):
                if abort_event.is_set():
                    raise asyncio.CancelledError
                result = await chat.complete(
                    inference_id=payload.model.inference_id,
                    adapter=payload.model.adapter,
                    api_key=payload.model.api_key,
                    api_base_url=payload.model.api_base_url,
                    provider_slug=payload.model.provider_slug,
                    prompt=criteria_prompt(description, task_label),
                    context=None,
                    display_name=payload.model.display_name,
                    temperature=0,
                )
                try:
                    criteria = parse_criteria(result.text)
                    break
                except (ValueError, TypeError):
                    if attempt == max_attempts:
                        raise
            registry.set_status(
                job_id,
                "ready_for_review",
                progress=1.0,
                completed_at=datetime.now(UTC),
                draft_criteria=list(criteria),
                message="Criteria drafted",
            )
            return

        if payload.mode == "draft_cases":
            prompt, context, task_label, count = case_request(payload)
            registry.set_status(job_id, "generating", progress=0.3, message="Drafting cases")
            cases: list[GoldenDraftSample] = []
            for attempt in range(1, max_attempts + 1):
                if abort_event.is_set():
                    raise asyncio.CancelledError
                result = await chat.complete(
                    inference_id=payload.model.inference_id,
                    adapter=payload.model.adapter,
                    api_key=payload.model.api_key,
                    api_base_url=payload.model.api_base_url,
                    provider_slug=payload.model.provider_slug,
                    prompt=case_prompt(prompt, context, task_label, count),
                    context=None,
                    display_name=payload.model.display_name,
                    temperature=0.7,
                )
                try:
                    cases = parse_cases(result.text, count)
                    break
                except (ValueError, TypeError):
                    if attempt == max_attempts:
                        raise
            registry.set_status(
                job_id,
                "ready_for_review",
                progress=1.0,
                completed_at=datetime.now(UTC),
                draft_samples=cases,
                message="Cases drafted",
            )
            return

        if payload.mode == "from_images":
            model = payload.model

            async def _read(prompt: str, parts: list[dict[str, object]]) -> str:
                result = await chat.complete(
                    inference_id=model.inference_id,
                    adapter=model.adapter,
                    api_key=model.api_key,
                    api_base_url=model.api_base_url,
                    provider_slug=model.provider_slug,
                    prompt=prompt,
                    context=None,
                    display_name=model.display_name,
                    temperature=0,
                    attachments=parts,
                )
                return result.text

            registry.set_status(
                job_id, "generating", progress=0.1, message="Reading document images"
            )
            drafts = await prefill_images(
                payload=payload,
                complete=_read,
                abort_event=abort_event,
                file_fetch=file_fetch,
                max_attempts=max_attempts,
                on_progress=lambda done, total: registry.set_status(
                    job_id,
                    "generating",
                    progress=0.1 + 0.85 * done / total,
                    message=f"Read {done}/{total} images",
                ),
            )
            registry.set_status(
                job_id,
                "ready_for_review",
                progress=1.0,
                completed_at=datetime.now(UTC),
                draft_samples=drafts,
                message="Pre-filled fields ready for review",
            )
            return

        contexts: list[tuple[list[str], str | None]] = []
        if payload.mode == "from_documents":
            registry.set_status(job_id, "parsing", progress=0.1, message="Reading documents")
            for doc in payload.documents or []:
                if abort_event.is_set():
                    raise asyncio.CancelledError
                key = f"document:{doc.document_id}"
                existing = checkpoints.get(key)
                if existing and existing.state == "succeeded":
                    text = str(existing.payload.get("text") or "")
                else:
                    status = 0
                    body = b""
                    content_type = None
                    for attempt in range(1, max_attempts + 1):
                        status, body, content_type = await download(doc.download_url)
                        if status < 400:
                            break
                        permanent = 400 <= status < 500
                        if permanent or attempt >= max_attempts:
                            if store is not None and permanent:
                                await store.commit_checkpoint(
                                    job_id,
                                    key,
                                    "failed_permanent",
                                    {"error": f"document fetch failed ({status})"},
                                )
                            raise InferenceError(
                                f"document fetch failed ({status})",
                                permanent=permanent or attempt >= max_attempts,
                                status=status,
                            )
                    text = extract_text(body, doc.mime_type or content_type, doc.original_name)
                    if not text:
                        raise InferenceError(
                            f"no text extracted from {doc.original_name}", permanent=True
                        )
                    if store is not None:
                        await store.commit_checkpoint(job_id, key, "succeeded", {"text": text})
                contexts.append((chunk_text(text), doc.original_name))
        else:
            contexts = [((group or []), None) for group in (payload.contexts or [])]

        if not contexts:
            registry.set_status(
                job_id,
                "failed",
                progress=1.0,
                completed_at=datetime.now(UTC),
                error_message="No contexts or documents provided",
            )
            return

        registry.set_status(job_id, "generating", progress=0.4, message="Generating goldens")
        drafts: list[GoldenDraftSample] = []
        model = payload.model
        from_documents = payload.mode == "from_documents"
        document_chunks = [rows for rows, _ in contexts]
        for index, (context_rows, source_name) in enumerate(contexts):
            if abort_event.is_set():
                raise asyncio.CancelledError
            key = f"context:{index}"
            existing = checkpoints.get(key)
            if existing and existing.state == "succeeded":
                drafts.extend(_samples_from_checkpoint(existing.payload))
                continue
            rng = random.Random(f"{job_id}:{index}")
            tasks = []
            if from_documents:
                mix = question_mix(
                    max_per_context, unanswerable_share, multi_hop_share, len(context_rows)
                )
                tasks = plan_tasks(mix, len(context_rows), rng)
                prompt = task_prompt(tasks, context_rows, source_name)
            else:
                prompt = (
                    "Create benchmark goldens from the context. "
                    f"Return a JSON array of at most {max_per_context} objects "
                    'with string keys "input" and "expected_output". '
                    "Use only the context.\n\nContext:\n" + "\n".join(context_rows)
                )
            rows: list[dict[str, str]] | None = None
            last_error: InferenceError | None = None
            for attempt in range(1, max_attempts + 1):
                try:
                    result = await chat.complete(
                        inference_id=model.inference_id,
                        adapter=model.adapter,
                        api_key=model.api_key,
                        api_base_url=model.api_base_url,
                        provider_slug=model.provider_slug,
                        prompt=prompt,
                        context=None,
                        display_name=model.display_name,
                    )
                    rows = parse_goldens(result.text, max_per_context)
                    break
                except InferenceError as err:
                    last_error = err
                    if err.permanent or attempt >= max_attempts:
                        raise
                except (json.JSONDecodeError, ValueError) as err:
                    last_error = InferenceError(str(err), permanent=False)
                    if attempt >= max_attempts:
                        raise last_error from err
            if rows is None:
                raise last_error or InferenceError(
                    "synthesis model returned nothing", permanent=True
                )
            if from_documents:
                samples = []
                for task, row in zip(tasks, rows, strict=False):
                    context, answer_chunks = assemble_context(
                        task, index, document_chunks, context_chunks, rng
                    )
                    answerable = task.question_type != "unanswerable"
                    expected = row["expected_output"] if answerable else UNANSWERABLE_REFERENCE
                    samples.append(
                        GoldenDraftSample(
                            input=row["input"],
                            expected_output=expected if include_expected else "",
                            context=context,
                            source_file=source_name,
                            question_type=task.question_type,
                            answerable=answerable,
                            answer_chunks=answer_chunks,
                        )
                    )
            else:
                samples = [
                    GoldenDraftSample(
                        input=row["input"],
                        expected_output=row["expected_output"] if include_expected else "",
                        context=context_rows,
                        source_file=source_name,
                    )
                    for row in rows
                ]
            if store is not None:
                await store.commit_checkpoint(
                    job_id,
                    key,
                    "succeeded",
                    {"draft_samples": [sample.model_dump(mode="json") for sample in samples]},
                )
            drafts.extend(samples)
            registry.set_status(
                job_id,
                "generating",
                progress=min(0.95, 0.4 + (0.5 * (index + 1) / len(contexts))),
                message=f"Generated context {index + 1}/{len(contexts)}",
            )

        registry.set_status(
            job_id,
            "ready_for_review",
            progress=1.0,
            completed_at=datetime.now(UTC),
            draft_samples=drafts,
            message="Synthesis ready for review",
        )
        logger.info("live synthesis complete", job_id=job_id, drafts=len(drafts))
    except asyncio.CancelledError:
        registry.set_status(job_id, "cancelled", completed_at=datetime.now(UTC))
    except InferenceError as err:
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message=str(err),
            message="Synthesis failed",
        )
    except Exception as err:  # noqa: BLE001
        logger.error("live synthesis failed", job_id=job_id, err=str(err))
        registry.set_status(
            job_id,
            "failed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            error_message=str(err),
            message="Synthesis failed",
        )
