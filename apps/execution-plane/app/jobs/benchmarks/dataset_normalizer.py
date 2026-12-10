"""Normalize typed GoldenDatasetSample values into benchmark records."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from math import isfinite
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
    id: str = ""
    kind: str = ""
    context: list[str] | None = None
    raw_input: Any = None
    raw_expected: dict[str, Any] = field(default_factory=dict)
    raw_context: Any = None
    environment: dict[str, Any] = field(default_factory=dict)
    metadata: dict[str, Any] = field(default_factory=dict)
    tags: list[str] = field(default_factory=list)
    source_file: str | None = None
    reference: str = ""
    reference_contexts: list[str] = field(default_factory=list)
    observed_contexts: list[str] = field(default_factory=list)
    expected_labels: dict[str, str] = field(default_factory=dict)
    answerable: bool | None = None
    # Images or PDF pages, with download links: (name, mime_type, url).
    files: tuple[tuple[str, str, str], ...] = ()
    # Retrieval cases: the candidate documents as (id, text), and the ids that should rank first.
    corpus: tuple[tuple[str, str], ...] = ()
    relevant_ids: tuple[str, ...] = ()
    # Pass/fail criteria the case's answer must meet, scored by rubric_score.
    rubric: tuple[str, ...] = ()


@dataclass(frozen=True)
class NormalizedDataset:
    records: list[NormalizedRecord]
    warnings: list[str] = field(default_factory=list)


@dataclass(frozen=True)
class ValidationIssue:
    record_index: int | None
    code: str
    message: str


_CASE_KINDS = {"text_generation", "chat", "rag", "structured_output", "agent", "retrieval"}


def _retrieval_case(
    row: dict[str, Any],
) -> tuple[tuple[tuple[str, str], ...], tuple[str, ...]] | str:
    """Corpus and relevant ids of a retrieval case, or why the case is invalid."""
    query = row["input"].get("query") if isinstance(row["input"], dict) else None
    if not isinstance(query, str) or not query.strip():
        return "retrieval input must have a non-empty query"
    context = row.get("context")
    documents = context.get("corpus") if isinstance(context, dict) else None
    if not isinstance(documents, list) or not documents:
        return "retrieval context must have a non-empty corpus"
    corpus: list[tuple[str, str]] = []
    for document in documents:
        doc_id = document.get("id") if isinstance(document, dict) else None
        text = document.get("text") if isinstance(document, dict) else None
        if (
            not isinstance(doc_id, str)
            or not doc_id
            or not isinstance(text, str)
            or not text.strip()
        ):
            return "retrieval corpus documents need an id and text"
        corpus.append((doc_id, text))
    if len({doc_id for doc_id, _ in corpus}) != len(corpus):
        return "retrieval corpus ids must be unique"
    expected = row["expected"]
    value = expected.get("value") if expected.get("type") == "equals" else None
    relevant = value.get("relevant_ids") if isinstance(value, dict) else None
    known = {doc_id for doc_id, _ in corpus}
    if (
        not isinstance(relevant, list)
        or not relevant
        or not all(isinstance(i, str) and i in known for i in relevant)
    ):
        return "retrieval expected must be an equals assertion with relevant_ids from the corpus"
    return tuple(corpus), tuple(relevant)


def _is_json_value(value: Any) -> bool:
    if value is None or isinstance(value, (str, bool, int)):
        return True
    if isinstance(value, float):
        return isfinite(value)
    if isinstance(value, list):
        return all(_is_json_value(item) for item in value)
    if isinstance(value, dict):
        return all(isinstance(key, str) and _is_json_value(item) for key, item in value.items())
    return False


def _json_text(value: Any) -> str:
    return (
        value
        if isinstance(value, str)
        else json.dumps(value, separators=(",", ":"), sort_keys=True)
    )


def user_query_text(record: NormalizedRecord) -> str:
    """Query string a RAG/chat generator should see, following Ragas `user_input`."""
    raw = record.raw_input
    if isinstance(raw, dict):
        for key in ("query", "user_query", "user_input", "question"):
            value = raw.get(key)
            if isinstance(value, str) and value.strip():
                return value
    if isinstance(raw, str) and raw.strip():
        return raw
    return record.input


def _chunk_text(chunk: Any) -> str | None:
    if isinstance(chunk, str) and chunk.strip():
        return chunk
    if not isinstance(chunk, dict):
        return None
    content = chunk.get("content") or chunk.get("text") or chunk.get("context")
    if not isinstance(content, str) or not content.strip():
        return None
    source = chunk.get("source") or chunk.get("title") or chunk.get("id") or chunk.get("documentId")
    if isinstance(source, str) and source.strip():
        return f"[{source}] {content}"
    return content


def retrieved_context_texts(record: NormalizedRecord) -> list[str]:
    """Chunk texts the generator is given, following Ragas `retrieved_contexts` / DeepEval `retrieval_context`."""
    raw = record.raw_input
    if not isinstance(raw, dict):
        return []
    chunks = raw.get("retrieved_contexts")
    if chunks is None:
        chunks = raw.get("retrieval_context")
    if not isinstance(chunks, list):
        return []
    return [text for text in (_chunk_text(chunk) for chunk in chunks) if text]


def _normalize_context(value: Any) -> list[str] | None:
    if value is None:
        return None
    if isinstance(value, list):
        return [_json_text(item) for item in value]
    return [_json_text(value)]


def _expected_text(expected: dict[str, Any]) -> str | None:
    assertion_type = expected.get("type")
    if assertion_type == "equals":
        return _json_text(expected["value"])
    if assertion_type == "contains":
        value = expected["value"]
        return "\n".join(value) if isinstance(value, list) else value
    if assertion_type == "matches":
        return expected["pattern"]
    if assertion_type == "json_schema":
        return _json_text(expected["schema"])
    return None


def _string_list(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    return [text for text in (_chunk_text(item) for item in value) if text]


def _reference_contexts(row: dict[str, Any]) -> list[str]:
    raw_contexts = row.get("referenceContexts")
    if raw_contexts is None:
        raw_contexts = row.get("reference_contexts")
    direct = _string_list(raw_contexts)
    if direct:
        return direct
    context = row.get("context")
    if isinstance(context, dict):
        nested = context.get("reference_contexts")
        if nested is None:
            nested = context.get("referenceContexts")
        return _string_list(nested)
    if isinstance(context, list):
        return _string_list(context)
    return []


_LIST_MARKER = re.compile(r"^\s*(?:[-*\u2022]|\d+[.)])\s+")
MAX_CRITERIA = 25
MAX_CRITERION_CHARS = 300


def criteria_list(raw: Any) -> tuple[str, ...]:
    """Criteria from a list of strings, or from text with one criterion per line.

    List markers are dropped, blanks and repeats are skipped, and the list is capped.
    """
    if isinstance(raw, str):
        items: list[Any] = raw.splitlines()
    elif isinstance(raw, list):
        items = raw
    else:
        return ()
    seen: set[str] = set()
    criteria: list[str] = []
    for item in items:
        if not isinstance(item, str):
            continue
        text = _LIST_MARKER.sub("", item).strip()[:MAX_CRITERION_CHARS]
        if not text or text.lower() in seen:
            continue
        seen.add(text.lower())
        criteria.append(text)
        if len(criteria) == MAX_CRITERIA:
            break
    return tuple(criteria)


def _case_files(raw: Any) -> tuple[tuple[str, str, str], ...]:
    if not isinstance(raw, list):
        return ()
    files = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        url, mime = item.get("url"), item.get("mimeType", item.get("mime_type"))
        name = (
            item.get("name") if isinstance(item.get("name"), str) and item.get("name") else "file"
        )
        if isinstance(url, str) and url and isinstance(mime, str) and mime:
            files.append((name, mime, url))
    return tuple(files)


def _reference_answer(row: dict[str, Any], expected: dict[str, Any]) -> str:
    direct = row.get("reference")
    if isinstance(direct, str) and direct.strip():
        return direct
    if expected.get("type") != "equals":
        return ""
    value = expected.get("value")
    if isinstance(value, str):
        return value
    if isinstance(value, dict) and isinstance(value.get("text"), str):
        return value["text"]
    return ""


def _expected_labels(row: dict[str, Any]) -> dict[str, str]:
    raw = row.get("expectedLabels")
    if raw is None:
        raw = row.get("expected_labels")
    if not isinstance(raw, dict):
        return {}
    labels: dict[str, str] = {}
    for key, value in raw.items():
        if isinstance(key, str) and isinstance(value, (str, int, float, bool)):
            labels[key] = str(value)
    return labels


def _observed_contexts(row: dict[str, Any]) -> list[str]:
    observation = row.get("observation")
    if not isinstance(observation, dict):
        return []
    raw = observation.get("retrievedContexts")
    if raw is None:
        raw = observation.get("retrieved_contexts")
    return _string_list(raw)


def _expected_tools(expected: dict[str, Any]) -> list[ExpectedToolCall] | None:
    if expected.get("type") != "equals" or not isinstance(expected.get("value"), dict):
        return None
    rows = expected["value"].get("expected_tools")
    if not isinstance(rows, list) or not rows:
        return None
    tools: list[ExpectedToolCall] = []
    for row in rows:
        if not isinstance(row, dict):
            return None
        name = row.get("tool_name")
        arguments = row.get("arguments")
        if (
            not isinstance(name, str)
            or not name
            or not isinstance(arguments, dict)
            or not _is_json_value(arguments)
        ):
            return None
        tools.append(ExpectedToolCall(tool_name=name, arguments=arguments))
    return tools


def _record_from_case(
    index: int, row: dict[str, Any]
) -> tuple[NormalizedRecord | None, str | None]:
    required = ("id", "kind", "input", "expected", "environment", "metadata", "tags")
    missing = [key for key in required if key not in row]
    if missing:
        return None, f"missing required field(s): {', '.join(missing)}"
    case_id = row["id"]
    kind = row["kind"]
    expected = row["expected"]
    if not isinstance(case_id, str) or not case_id:
        return None, "id must be a non-empty string"
    if kind not in _CASE_KINDS:
        return None, "kind is invalid"
    if not _is_json_value(row["input"]):
        return None, "input must be JSON-safe"
    if not isinstance(expected, dict) or not isinstance(expected.get("type"), str):
        return None, "expected must be an assertion object"
    if not isinstance(row["environment"], dict) or not _is_json_value(row["environment"]):
        return None, "environment must be a JSON object"
    if not isinstance(row["metadata"], dict) or not _is_json_value(row["metadata"]):
        return None, "metadata must be a JSON object"
    if not isinstance(row["tags"], list) or not all(
        isinstance(tag, str) and tag.strip() for tag in row["tags"]
    ):
        return None, "tags must be non-empty strings"
    if "context" in row and not _is_json_value(row["context"]):
        return None, "context must be JSON-safe"
    source_file = row.get("sourceFile")
    if source_file is not None and (not isinstance(source_file, str) or not source_file.strip()):
        return None, "sourceFile must be a non-empty string"

    corpus: tuple[tuple[str, str], ...] = ()
    relevant_ids: tuple[str, ...] = ()
    if kind == "retrieval":
        parsed = _retrieval_case(row)
        if isinstance(parsed, str):
            return None, parsed
        corpus, relevant_ids = parsed

    if kind == "agent":
        tools = _expected_tools(expected)
        if tools is None:
            return None, "agent expected must be an equals assertion with non-empty expected_tools"
        expected_output = ""
    else:
        tools = []
        expected_output = _expected_text(expected)
        if expected_output is None:
            return None, "expected assertion is invalid"

    return (
        NormalizedRecord(
            index=index,
            id=case_id,
            kind=kind,
            input=_json_text(row["input"]),
            expected_output=expected_output,
            expected_tools=tools,
            context=_normalize_context(row.get("context")),
            raw_input=row["input"],
            raw_expected=expected,
            raw_context=row.get("context"),
            environment=row["environment"],
            metadata=row["metadata"],
            tags=row["tags"],
            source_file=source_file,
            reference=_reference_answer(row, expected),
            reference_contexts=_reference_contexts(row),
            observed_contexts=_observed_contexts(row),
            expected_labels=_expected_labels(row),
            answerable=row.get("answerable") if isinstance(row.get("answerable"), bool) else None,
            files=_case_files(row.get("files")),
            corpus=corpus,
            relevant_ids=relevant_ids,
            rubric=criteria_list(row.get("rubric")),
        ),
        None,
    )


class DatasetNormalizer:
    @staticmethod
    def normalize(raw: dict[str, Any]) -> NormalizedDataset:
        warnings: list[str] = []
        records: list[NormalizedRecord] = []

        samples = raw.get("samples")
        if not isinstance(samples, list):
            return NormalizedDataset(records=[], warnings=["dataset missing samples"])

        ids: set[str] = set()
        for index, row in enumerate(samples):
            if not isinstance(row, dict):
                warnings.append(f"sample at index {index} is not an object")
                continue
            record, error = _record_from_case(index, row)
            if error:
                warnings.append(f"sample at index {index} {error}")
                continue
            assert record is not None
            if record.id in ids:
                warnings.append(f"sample at index {index} has duplicate id")
                continue
            ids.add(record.id)
            records.append(record)
        return NormalizedDataset(records=records, warnings=warnings)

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
