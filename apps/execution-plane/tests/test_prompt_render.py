"""Pinned workspace prompts rendered per case. Mirrors prompt-template-render.test.ts."""

import pytest

from app.jobs.benchmarks.benchmark_runtime import _runtime_messages
from app.jobs.benchmarks.dataset_normalizer import NormalizedRecord
from app.jobs.benchmarks.prompt_render import (
    PromptRenderError,
    PromptTemplate,
    case_slot_values,
    parse_prompt_template,
    render_for_record,
    template_slots,
)


def record(**kwargs) -> NormalizedRecord:
    base = {"index": 0, "input": "What is the refund window?", "expected_output": "30 days"}
    base.update(kwargs)
    return NormalizedRecord(**base)


def test_template_slots_are_unique_and_ordered() -> None:
    assert template_slots("A {{question}} B {{ context }} C {{question}}") == [
        "question",
        "context",
    ]
    assert template_slots("No slots.") == []


def test_parse_prompt_template_ignores_malformed_config() -> None:
    assert parse_prompt_template(None) is None
    assert parse_prompt_template({"template_id": "t1", "version": "2", "body": "x"}) is None
    parsed = parse_prompt_template(
        {"template_id": "t1", "version": 2, "body": "Answer: {{question}}"}
    )
    assert parsed == PromptTemplate(template_id="t1", version=2, body="Answer: {{question}}")


def test_case_values_cover_input_question_and_context_but_not_answers() -> None:
    values = case_slot_values(
        record(
            raw_input={
                "user_input": "Total?",
                "receipt_text": "TOTAL 12.50",
                "retrieved_contexts": [{"content": "page 1"}, "page 2"],
                "expected": "12.50",
            }
        )
    )
    assert values["question"] == "Total?"
    assert values["receipt_text"] == "TOTAL 12.50"
    assert values["context"] == "[1] page 1\n\n[2] page 2"
    assert "expected" not in values


def test_render_fills_slots_and_fails_on_missing_ones() -> None:
    template = PromptTemplate("t1", 1, "Context:\n{{context}}\n\nQuestion: {{question}}")
    rendered = render_for_record(
        template, record(raw_input="Why?", raw_context=["Chunk A", "Chunk B"])
    )
    assert rendered == "Context:\n[1] Chunk A\n\n[2] Chunk B\n\nQuestion: Why?"
    with pytest.raises(PromptRenderError, match=r"\{\{receipt_text\}\}"):
        render_for_record(PromptTemplate("t1", 1, "{{receipt_text}}"), record())


def test_messages_without_template_are_unchanged() -> None:
    messages = _runtime_messages(record(context=["Policy text"]))
    assert [(m.role, m.content) for m in messages] == [
        ("system", "Policy text"),
        ("user", "What is the refund window?"),
    ]


def test_slotted_template_becomes_the_single_user_message() -> None:
    template = PromptTemplate("t1", 3, "Use the policy.\n{{context}}\nQ: {{question}}")
    messages = _runtime_messages(
        record(raw_input="Why?", context=["Policy text"], raw_context=["Policy text"]), template
    )
    assert [(m.role, m.content) for m in messages] == [
        ("user", "Use the policy.\n[1] Policy text\nQ: Why?")
    ]


def test_template_without_slots_is_the_system_message_before_case_context() -> None:
    template = PromptTemplate("t1", 1, "You are a support assistant. Answer only from context.")
    messages = _runtime_messages(record(context=["Policy text"]), template)
    assert [(m.role, m.content) for m in messages] == [
        ("system", "You are a support assistant. Answer only from context.\n\nPolicy text"),
        ("user", "What is the refund window?"),
    ]
