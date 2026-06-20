"""Normalize inbound dataset shapes into canonical evaluation records."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class ExpectedToolCall:
    tool_name: str
    arguments: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class NormalizedRecord:
    index: int
    input: str
    expected_output: str
    expected_tools: list[ExpectedToolCall] = field(default_factory=list)
    context: list[str] | None = None
    evaluation_criteria: list[str] | None = None


@dataclass(frozen=True)
class NormalizedDataset:
    records: list[NormalizedRecord]
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class ValidationIssue:
    record_index: int | None
    code: str
    message: str


def _parse_expected_tools(raw: str) -> list[ExpectedToolCall]:
    stripped = raw.strip()
    if not stripped:
        return []

    if stripped.startswith("{"):
        try:
            parsed = json.loads(stripped)
        except json.JSONDecodeError:
            return []
        if not isinstance(parsed, dict):
            return []
        tool_rows = parsed.get("expected_tools") or parsed.get("tools")
        if not isinstance(tool_rows, list):
            return []
        tools: list[ExpectedToolCall] = []
        for row in tool_rows:
            if not isinstance(row, dict):
                continue
            name = row.get("tool_name") or row.get("name")
            if not isinstance(name, str) or not name:
                continue
            args = row.get("arguments") or row.get("args") or {}
            tools.append(
                ExpectedToolCall(
                    tool_name=name,
                    arguments=args if isinstance(args, dict) else {},
                )
            )
        return tools

    return []


def _record_from_row(index: int, row: dict[str, Any]) -> NormalizedRecord | None:
    input_text = row.get("input")
    if not isinstance(input_text, str):
        return None

    expected = row.get("expected_output") or row.get("expectedOutput") or ""
    if not isinstance(expected, str):
        expected = str(expected)

    context = row.get("context")
    if context is not None and not isinstance(context, list):
        context = None
    elif isinstance(context, list):
        context = [str(item) for item in context]

    criteria = row.get("evaluation_criteria") or row.get("evaluationCriteria")
    if criteria is not None and not isinstance(criteria, list):
        criteria = None
    elif isinstance(criteria, list):
        criteria = [str(item) for item in criteria]

    return NormalizedRecord(
        index=index,
        input=input_text,
        expected_output=expected,
        expected_tools=_parse_expected_tools(expected),
        context=context,
        evaluation_criteria=criteria,
    )


class DatasetNormalizer:
    @staticmethod
    def normalize(raw: dict[str, Any]) -> NormalizedDataset:
        warnings: list[str] = []
        records: list[NormalizedRecord] = []

        samples = raw.get("samples")
        if isinstance(samples, list):
            for index, row in enumerate(samples):
                if not isinstance(row, dict):
                    warnings.append(f"sample at index {index} is not an object")
                    continue
                record = _record_from_row(index, row)
                if record is None:
                    warnings.append(f"sample at index {index} missing input")
                    continue
                records.append(record)
            return NormalizedDataset(records=records, warnings=warnings)

        rows = raw.get("rows")
        if isinstance(rows, list):
            for index, row in enumerate(rows):
                if not isinstance(row, dict):
                    warnings.append(f"row at index {index} is not an object")
                    continue
                mapped = {
                    "input": row.get("input") or row.get("prompt") or row.get("question"),
                    "expected_output": row.get("expected_output")
                    or row.get("expectedOutput")
                    or row.get("answer"),
                    "context": row.get("context"),
                    "evaluation_criteria": row.get("evaluation_criteria"),
                }
                record = _record_from_row(index, mapped)
                if record is None:
                    warnings.append(f"row at index {index} missing input")
                    continue
                records.append(record)
            return NormalizedDataset(records=records, warnings=warnings)

        return NormalizedDataset(records=[], warnings=["dataset missing samples or rows"])

    @staticmethod
    def validate(records: list[NormalizedRecord]) -> list[ValidationIssue]:
        issues: list[ValidationIssue] = []
        for record in records:
            if not record.input.strip():
                issues.append(
                    ValidationIssue(
                        record_index=record.index,
                        code="empty_input",
                        message="Record input is empty",
                    )
                )
        return issues
