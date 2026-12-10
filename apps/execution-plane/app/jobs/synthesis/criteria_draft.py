"""Draft pass/fail criteria for a dataset from the user's own description of a good answer."""

from __future__ import annotations

import json
import re

from app.contracts.schemas import GoldenSynthesisRequest
from app.jobs.benchmarks.dataset_normalizer import criteria_list

MIN_CRITERIA = 3
MAX_DRAFTED = 10


def criteria_request(payload: GoldenSynthesisRequest) -> tuple[str, str | None]:
    """The description and task label of a draft_criteria job. Raises when there is no description."""
    options = payload.options
    description = (options.criteria_description or "").strip() if options else ""
    if not description:
        raise ValueError("draft_criteria needs a description of a good answer")
    return description, (options.task_label if options else None)


def criteria_prompt(description: str, task_label: str | None) -> str:
    task = f"The answers come from: {task_label}.\n" if task_label else ""
    return (
        "You write grading criteria for an AI evaluation.\n"
        f"{task}"
        "Turn the user's description of a good answer into 5 to 10 pass/fail criteria.\n"
        "Each criterion is one short sentence a grader can check by reading only the answer, "
        "starts with a verb (for example 'Names', 'Cites', 'Stays under'), and tests one thing.\n"
        "Keep the user's own requirements; add only what any good answer to this task needs.\n"
        'Return JSON {"criteria": ["..."]} and nothing else.\n\n'
        f"Description of a good answer:\n{description}"
    )


def parse_criteria(text: str) -> tuple[str, ...]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("model response was not JSON")
    parsed = json.loads(cleaned[start : end + 1])
    criteria = criteria_list(parsed.get("criteria") if isinstance(parsed, dict) else None)[
        :MAX_DRAFTED
    ]
    if len(criteria) < MIN_CRITERIA:
        raise ValueError("model response held too few criteria")
    return criteria


def mock_criteria(description: str) -> tuple[str, ...]:
    """Deterministic criteria for the mock runner: one per sentence of the description."""
    sentences = [part.strip() for part in re.split(r"[.;\n]+", description) if part.strip()]
    drafted = [f"Meets this requirement: {sentence}" for sentence in sentences]
    drafted += [
        "Answers the question that was asked",
        "Contains no claims that contradict the sources it gives",
    ]
    return criteria_list(drafted)[:MAX_DRAFTED]
