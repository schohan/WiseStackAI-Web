"""Pre-filling field extraction cases from document images.

A vision model reads each image and proposes the field values. They are a starting point for a
person to correct on the labelling screen, never ground truth: the cases stay unreviewed until
someone checks them.
"""

from __future__ import annotations

import asyncio
import hashlib
import json
import re
from collections.abc import Awaitable, Callable
from typing import Any

from app.contracts.schemas import ExtractionField, GoldenDraftSample, GoldenSynthesisRequest
from app.jobs.benchmarks.case_files import CaseFileCache, CaseFileRef, FileFetch
from app.providers.inference_client import InferenceError

DEFAULT_EXTRACTION_PROMPT = "Extract the fields below from this document."

FIELD_HINTS = {
    "text": "text",
    "number": "a number",
    "money": "an amount as printed, e.g. $12.50",
    "date": "a date as YYYY-MM-DD",
    "list": 'a list; use objects for line items, e.g. {"name": ..., "price": ...}',
}

Complete = Callable[[str, list[dict[str, Any]]], Awaitable[str]]
Progress = Callable[[int, int], None]


def prefill_prompt(extraction_prompt: str | None, fields: list[ExtractionField]) -> str:
    keys = "\n".join(f"- {field.name}: {FIELD_HINTS[field.type]}" for field in fields)
    return (
        f"{(extraction_prompt or DEFAULT_EXTRACTION_PROMPT).strip()}\n\n"
        "Return only a JSON object with these keys. Use null for a field the document does not show.\n"
        f"{keys}"
    )


def parse_fields(text: str, fields: list[ExtractionField]) -> dict[str, Any]:
    """The schema's fields from the model's JSON reply; other keys are dropped."""
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end < start:
        raise ValueError("model reply held no JSON object")
    parsed = json.loads(cleaned[start : end + 1])
    if not isinstance(parsed, dict):
        # Bad model output, not a caller bug: callers catch ValueError.
        raise ValueError("model reply was not a JSON object")  # noqa: TRY004
    return {
        field.name: parsed[field.name] for field in fields if parsed.get(field.name) is not None
    }


def mock_fields(fields: list[ExtractionField], seed: str) -> dict[str, Any]:
    """Stable placeholder values so the labelling flow can be exercised without a model."""
    n = int(hashlib.sha256(seed.encode()).hexdigest()[:6], 16)
    values: dict[str, Any] = {}
    for field in fields:
        if field.type == "number":
            values[field.name] = n % 100
        elif field.type == "money":
            values[field.name] = f"${n % 90 + 10}.{n % 100:02d}"
        elif field.type == "date":
            values[field.name] = f"2026-{n % 12 + 1:02d}-{n % 28 + 1:02d}"
        elif field.type == "list":
            values[field.name] = [
                {"name": f"Item {i + 1}", "price": f"{(n >> i) % 20 + 1}.00"} for i in range(2)
            ]
        else:
            values[field.name] = f"Mock {field.name}"
    return values


def image_draft(
    payload: GoldenSynthesisRequest, document_id: str, name: str, fields: dict[str, Any]
) -> GoldenDraftSample:
    options = payload.options
    return GoldenDraftSample(
        input=(
            options.extraction_prompt
            if options and options.extraction_prompt
            else DEFAULT_EXTRACTION_PROMPT
        ),
        expected_output="",
        source_file=name,
        document_id=document_id,
        extracted_fields=fields,
    )


async def prefill_images(
    *,
    payload: GoldenSynthesisRequest,
    complete: Complete,
    abort_event: asyncio.Event,
    file_fetch: FileFetch | None = None,
    on_progress: Progress | None = None,
    max_attempts: int = 3,
) -> list[GoldenDraftSample]:
    """One draft per image. An unreadable reply leaves that case's fields empty for the person
    labelling it; a failed download or a rejected request fails the job."""
    fields = (payload.options.field_schema if payload.options else None) or []
    if not fields:
        raise InferenceError("from_images needs a field schema", permanent=True)
    prompt = prefill_prompt(payload.options.extraction_prompt if payload.options else None, fields)
    cache = CaseFileCache(file_fetch)
    documents = payload.documents or []
    drafts: list[GoldenDraftSample] = []
    for index, doc in enumerate(documents):
        if abort_event.is_set():
            raise asyncio.CancelledError
        ref = CaseFileRef(
            name=doc.original_name, mime_type=doc.mime_type or "image/png", url=doc.download_url
        )
        parts = await cache.parts_for([ref])
        values: dict[str, Any] = {}
        for attempt in range(1, max_attempts + 1):
            try:
                values = parse_fields(await complete(prompt, parts), fields)
                break
            except (json.JSONDecodeError, ValueError):
                if attempt >= max_attempts:
                    values = {}
            except InferenceError as err:
                if err.permanent or attempt >= max_attempts:
                    raise
        drafts.append(image_draft(payload, doc.document_id, doc.original_name, values))
        if on_progress:
            on_progress(index + 1, len(documents))
    return drafts
