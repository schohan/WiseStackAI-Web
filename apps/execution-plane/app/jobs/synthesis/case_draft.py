"""Draft a few starter test cases from one prompt, so a user can begin a dataset without writing every case."""

from __future__ import annotations

import json
import re

from app.contracts.schemas import GoldenDraftSample, GoldenSynthesisRequest

DEFAULT_CASES = 3
MAX_CASES = 5


def case_request(payload: GoldenSynthesisRequest) -> tuple[str, str | None, str | None, int]:
    """The prompt, context, task label and case count of a draft_cases job. Raises when there is no prompt."""
    options = payload.options
    prompt = (options.case_prompt or "").strip() if options else ""
    if not prompt:
        raise ValueError("draft_cases needs a prompt")
    context = (options.case_context or "").strip() or None if options else None
    count = options.case_count if options and options.case_count else DEFAULT_CASES
    return prompt, context, (options.task_label if options else None), max(1, min(count, MAX_CASES))


def case_prompt(prompt: str, context: str | None, task_label: str | None, count: int) -> str:
    task = f"The task type is: {task_label}.\n" if task_label else ""
    shared = f"\nContext every case shares:\n{context}\n" if context else ""
    return (
        "You write test cases for comparing AI models on one task.\n"
        f"{task}"
        f"Here is an example input the user sends to the model. Write {count} NEW inputs for the same task: "
        "vary the topic, difficulty and edge cases, and keep the same style and format as the example. "
        "Do not repeat the example.\n"
        "For each input, write the answer a careful expert would give. It is the reference a grader compares "
        "model answers against, so make it correct and complete, without filler.\n"
        'Return JSON {"cases": [{"input": "...", "expected": "..."}]} and nothing else.\n\n'
        f"Example input:\n{prompt}\n{shared}"
    )


def parse_cases(text: str, limit: int) -> list[GoldenDraftSample]:
    cleaned = text.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned)
    start, end = cleaned.find("{"), cleaned.rfind("}")
    if start < 0 or end <= start:
        raise ValueError("model response was not JSON")
    parsed = json.loads(cleaned[start : end + 1])
    rows = parsed.get("cases") if isinstance(parsed, dict) else None
    if not isinstance(rows, list):
        # Bad model output, not a caller bug: callers catch ValueError.
        raise ValueError("model response held no cases")  # noqa: TRY004
    cases: list[GoldenDraftSample] = []
    for row in rows:
        if not isinstance(row, dict):
            continue
        case_input, expected = row.get("input"), row.get("expected")
        if (
            isinstance(case_input, str)
            and case_input.strip()
            and isinstance(expected, str)
            and expected.strip()
        ):
            cases.append(
                GoldenDraftSample(input=case_input.strip(), expected_output=expected.strip())
            )
        if len(cases) >= limit:
            break
    if not cases:
        raise ValueError("model response held no usable cases")
    return cases


def mock_cases(prompt: str, count: int) -> list[GoldenDraftSample]:
    """Deterministic cases for the mock runner."""
    first_line = prompt.strip().splitlines()[0][:120]
    return [
        GoldenDraftSample(
            input=f"Variation {index + 1} of: {first_line}",
            expected_output=f"Reference answer for variation {index + 1}.",
        )
        for index in range(count)
    ]
