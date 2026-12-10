"""Workspace prompt templates rendered per dataset case.

Mirror of apps/control-plane/src/lib/prompt-template-render.ts. Keep the two in step:
the control plane checks slots before a run starts, this module renders them during it.
A case fills a slot from its own input and context. Expected answers are never exposed.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from typing import Any

from app.jobs.benchmarks.citations import number_chunks
from app.jobs.benchmarks.dataset_normalizer import NormalizedRecord

SLOT_PATTERN = re.compile(r"\{\{\s*([A-Za-z_][A-Za-z0-9_]*)\s*\}\}")
QUESTION_SLOTS = ("question", "query", "user_input")
HIDDEN_FIELDS = frozenset(
    {"expected", "expected_output", "reference", "expectedOutcome", "expectedLabels", "rubric"}
)


@dataclass(frozen=True)
class PromptTemplate:
    template_id: str
    version: int
    body: str

    @property
    def slots(self) -> list[str]:
        return template_slots(self.body)


class PromptRenderError(ValueError):
    """A case cannot fill a slot the pinned prompt uses."""


def parse_prompt_template(raw: Any) -> PromptTemplate | None:
    """Read `eval_config.prompt`. Anything malformed means no template, the pre-pin behaviour."""
    if not isinstance(raw, dict):
        return None
    body = raw.get("body")
    version = raw.get("version")
    template_id = raw.get("template_id")
    if not isinstance(body, str) or not body.strip() or not isinstance(version, int):
        return None
    return PromptTemplate(template_id=str(template_id or ""), version=version, body=body)


def template_slots(body: str) -> list[str]:
    seen: dict[str, None] = {}
    for match in SLOT_PATTERN.finditer(body):
        seen.setdefault(match.group(1), None)
    return list(seen)


def _as_text(value: Any) -> str | None:
    if value is None:
        return None
    if isinstance(value, str):
        return value
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)):
        return str(value)
    return json.dumps(value, indent=2)


def _join_chunks(value: Any) -> str | None:
    if not isinstance(value, list):
        return None
    texts: list[str] = []
    for chunk in value:
        if isinstance(chunk, str):
            text: str | None = chunk
        elif isinstance(chunk, dict):
            text = _as_text(chunk.get("content", chunk.get("text")))
        else:
            text = None
        if text and text.strip():
            texts.append(text)
    return number_chunks(texts) if texts else None


def case_slot_values(record: NormalizedRecord) -> dict[str, str]:
    raw_input = record.raw_input if record.raw_input is not None else record.input
    raw_context = record.raw_context if record.raw_context is not None else record.context
    values: dict[str, str] = {}

    input_text = _as_text(raw_input)
    if input_text is not None:
        values["input"] = input_text

    input_object = raw_input if isinstance(raw_input, dict) else None
    if input_object is not None:
        for key, value in input_object.items():
            if key in HIDDEN_FIELDS:
                continue
            text = _as_text(value)
            if text is not None:
                values[key] = text

    if input_object is not None:
        question = _as_text(
            input_object.get("question", input_object.get("query", input_object.get("user_input")))
        )
    elif isinstance(raw_input, str):
        question = raw_input
    else:
        question = None
    if question is not None:
        for alias in QUESTION_SLOTS:
            values[alias] = question

    retrieved = (
        _join_chunks(input_object.get("retrieved_contexts", input_object.get("retrieval_context")))
        if input_object is not None
        else None
    )
    context = retrieved or _join_chunks(raw_context)
    if context is None and isinstance(raw_context, str):
        context = raw_context
    if context is None and isinstance(raw_context, dict):
        context = _as_text(raw_context)
    if context is not None:
        values["context"] = context
    return values


def render_for_record(template: PromptTemplate, record: NormalizedRecord) -> str:
    """Fill every slot from the case, or raise when the case lacks one."""
    values = case_slot_values(record)
    missing = [slot for slot in template.slots if slot not in values]
    if missing:
        listed = ", ".join(f"{{{{{slot}}}}}" for slot in missing)
        raise PromptRenderError(
            f"The pinned prompt uses {listed}, which this case does not provide."
        )
    return SLOT_PATTERN.sub(lambda match: values[match.group(1)], template.body)
