"""Tests for mock inference client."""

from __future__ import annotations

import pytest

from app.core.dataset_normalizer import ExpectedToolCall, NormalizedRecord
from app.config import Settings
from app.core.inference_client import InferenceError, MockInferenceClient, ProviderInferenceClient
from app.core.schemas import ModelMeta


@pytest.mark.asyncio
async def test_infer_is_deterministic_for_same_key() -> None:
    client = MockInferenceClient(run_id="run_det")
    record = NormalizedRecord(index=0, input="hello", expected_output="world", expected_tools=[])
    model = ModelMeta(model_id="m1", display_name="Model One", provider_id="openai")

    first = await client.infer(record=record, model=model, run_index=0)
    second = await client.infer(record=record, model=model, run_index=0)
    assert first.text == second.text
    assert first.latency_ms == second.latency_ms
    assert first.token_count == second.token_count


@pytest.mark.asyncio
async def test_infer_emits_expected_tools_with_drop_probability_zero(monkeypatch) -> None:
    client = MockInferenceClient(run_id="run_tools")
    record = NormalizedRecord(
        index=0,
        input="search",
        expected_output="{}",
        expected_tools=[ExpectedToolCall("search", {"q": "cats"})],
    )
    model = ModelMeta(model_id="m1", display_name="Model One", provider_id="openai")

    import random

    def always_keep(_self: random.Random) -> float:
        return 1.0

    monkeypatch.setattr(random.Random, "random", always_keep)
    response = await client.infer(record=record, model=model, run_index=0)
    assert len(response.tool_calls) == 1
    assert response.tool_calls[0].tool_name == "search"


@pytest.mark.asyncio
async def test_missing_openrouter_key_names_the_model() -> None:
    client = ProviderInferenceClient(Settings())
    with pytest.raises(InferenceError, match="GPT-4o mini \\(openai/gpt-4o-mini\\)") as caught:
        await client.complete(
            inference_id="openai/gpt-4o-mini",
            display_name="GPT-4o mini",
            adapter=None,
            api_key=None,
            api_base_url=None,
            provider_slug=None,
            prompt="hi",
            context=None,
        )
    assert "OpenRouter" in str(caught.value)
    assert "EXEC_OPENROUTER_API_KEY" in str(caught.value)
