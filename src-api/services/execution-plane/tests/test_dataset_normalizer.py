"""Tests for dataset normalization."""

from __future__ import annotations

from app.core.dataset_normalizer import DatasetNormalizer


def test_normalize_samples_shape() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                {
                    "input": "Hello",
                    "expected_output": "World",
                    "context": ["ctx"],
                    "evaluation_criteria": ["be concise"],
                }
            ]
        }
    )
    assert len(dataset.records) == 1
    record = dataset.records[0]
    assert record.input == "Hello"
    assert record.expected_output == "World"
    assert record.context == ["ctx"]
    assert record.evaluation_criteria == ["be concise"]


def test_normalize_rows_shape() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "rows": [
                {"prompt": "Q1", "answer": "A1"},
            ]
        }
    )
    assert len(dataset.records) == 1
    assert dataset.records[0].input == "Q1"
    assert dataset.records[0].expected_output == "A1"


def test_parse_expected_tools_from_json() -> None:
    dataset = DatasetNormalizer.normalize(
        {
            "samples": [
                {
                    "input": "run tools",
                    "expected_output": (
                        '{"expected_tools": [{"tool_name": "search", "arguments": {"q": "cats"}}]}'
                    ),
                }
            ]
        }
    )
    tools = dataset.records[0].expected_tools
    assert len(tools) == 1
    assert tools[0].tool_name == "search"
    assert tools[0].arguments == {"q": "cats"}


def test_validate_flags_empty_input() -> None:
    dataset = DatasetNormalizer.normalize({"samples": [{"input": "  ", "expected_output": "x"}]})
    issues = DatasetNormalizer.validate(dataset.records)
    assert len(issues) == 1
    assert issues[0].code == "empty_input"
