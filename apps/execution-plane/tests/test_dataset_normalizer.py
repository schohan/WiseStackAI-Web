"""Tests for dataset normalization."""

from __future__ import annotations

from app.jobs.evaluations.dataset_normalizer import (
    DatasetNormalizer,
    retrieved_context_texts,
    user_query_text,
)


def _case(kind: str, *, expected: dict | None = None, **overrides: object) -> dict:
    return {
        "id": f"{kind}-case",
        "kind": kind,
        "input": "Hello",
        "context": {"document": "ctx"},
        "expected": expected or {"type": "equals", "value": "World"},
        "environment": {"locale": "en"},
        "metadata": {"source": "test"},
        "tags": ["smoke"],
        "sourceFile": "fixture.json",
        **overrides,
    }


def test_normalize_preserves_typed_case_fields() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                _case("text_generation"),
            ]
        }
    )
    assert len(dataset.records) == 1
    record = dataset.records[0]
    assert record.input == "Hello"
    assert record.expected_output == "World"
    assert record.context == ['{"document":"ctx"}']
    assert record.id == "text_generation-case"
    assert record.kind == "text_generation"
    assert record.raw_input == "Hello"
    assert record.raw_expected == {"type": "equals", "value": "World"}
    assert record.raw_context == {"document": "ctx"}
    assert record.environment == {"locale": "en"}
    assert record.metadata == {"source": "test"}
    assert record.tags == ["smoke"]
    assert record.source_file == "fixture.json"


def test_normalize_all_supported_text_case_kinds() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                _case("text_generation"),
                _case("chat", expected={"type": "contains", "value": ["Hello", "World"]}),
                _case("rag", expected={"type": "matches", "pattern": "World"}),
                _case("structured_output", expected={"type": "json_schema", "schema": {"type": "object"}}),
            ]
        }
    )
    assert len(dataset.records) == 4
    assert [record.expected_output for record in dataset.records] == [
        "World",
        "Hello\nWorld",
        "World",
        '{"type":"object"}',
    ]


def test_rag_input_exposes_query_and_retrieved_chunks() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                _case(
                    "rag",
                    input={
                        "query": "What is the electronics return window?",
                        "retrieved_contexts": [
                            {
                                "id": "policy-returns-electronics",
                                "source": "Electronics Returns",
                                "content": "Electronics can be returned within 14 days of purchase with a valid receipt.",
                            },
                            {
                                "id": "policy-returns-standard",
                                "source": "Standard Returns",
                                "content": "Standard items have a 30-day return policy.",
                            },
                        ],
                    },
                    context={
                        "reference_contexts": [
                            {
                                "id": "policy-returns-electronics",
                                "source": "Electronics Returns",
                                "content": "Electronics can be returned within 14 days of purchase with a valid receipt.",
                            }
                        ],
                        "reference_context_ids": ["policy-returns-electronics"],
                    },
                    expected={
                        "type": "equals",
                        "value": {
                            "text": "Electronics must be returned within 14 days with a valid receipt.",
                            "citations": ["policy-returns-electronics"],
                        },
                    },
                )
            ]
        }
    )
    record = dataset.records[0]
    assert user_query_text(record) == "What is the electronics return window?"
    texts = retrieved_context_texts(record)
    assert len(texts) == 2
    assert "14 days" in texts[0]
    assert texts[0].startswith("[Electronics Returns]")
    assert "30-day" in texts[1]


def test_normalize_agent_tools_from_typed_expected_assertion() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                _case(
                    "agent",
                    expected={
                        "type": "equals",
                        "value": {
                            "expected_tools": [
                                {"tool_name": "search", "arguments": {"q": "cats"}}
                            ]
                        },
                    },
                )
            ]
        }
    )
    tools = dataset.records[0].expected_tools
    assert len(tools) == 1
    assert tools[0].tool_name == "search"
    assert tools[0].arguments == {"q": "cats"}


def test_normalize_rejects_legacy_and_invalid_typed_shapes() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                {"input": "legacy", "expected_output": "not accepted"},
                _case("unknown"),
                _case("agent"),
                _case("chat", tags=[""]),
            ]
        }
    )
    assert dataset.records == []
    assert len(dataset.warnings) == 4


def test_validate_flags_empty_input() -> None:
    dataset = DatasetNormalizer.normalize({"samples": [_case("text_generation", input="  ")]})
    issues = DatasetNormalizer.validate(dataset.records)
    assert len(issues) == 1
    assert issues[0].code == "empty_input"
