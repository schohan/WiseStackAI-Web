"""Tests for mock inference client."""

from __future__ import annotations

import pytest

from app.config import Settings
from app.contracts.schemas import ModelMeta
from app.jobs.benchmarks.dataset_normalizer import ExpectedToolCall, NormalizedRecord
from app.providers.inference_client import (
    InferenceError,
    MockInferenceClient,
    ProviderInferenceClient,
    RuntimeMessage,
    RuntimeTool,
    validate_structured_output,
)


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


def test_structured_output_validation_rejects_missing_required_field() -> None:
    with pytest.raises(InferenceError, match="missing required field"):
        validate_structured_output(
            '{"answer":"yes"}',
            {
                "type": "object",
                "required": ["answer", "confidence"],
                "properties": {"answer": {"type": "string"}, "confidence": {"type": "number"}},
            },
        )


@pytest.mark.asyncio
async def test_provider_agent_turn_sends_typed_messages_and_parses_tool_calls() -> None:
    seen: dict[str, object] = {}

    async def transport(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        del url, headers, timeout_s
        seen.update(json_body)
        import httpx

        return httpx.Response(
            200,
            json={
                "choices": [
                    {
                        "message": {
                            "content": "",
                            "tool_calls": [
                                {
                                    "function": {
                                        "name": "lookup",
                                        "arguments": '{"id":"42"}',
                                    }
                                }
                            ],
                        }
                    }
                ],
                "usage": {"total_tokens": 4},
            },
        )

    client = ProviderInferenceClient(
        Settings(inference_mode="live", openrouter_api_key="sk-test"),
        transport=transport,
    )
    response = await client.infer_turn(
        record=NormalizedRecord(index=0, input="lookup", expected_output=""),
        model=ModelMeta(
            model_id="m1",
            display_name="M1",
            provider_id="openrouter",
            inference_id="openai/gpt-4o-mini",
        ),
        run_index=0,
        messages=[RuntimeMessage(role="user", content="lookup 42")],
        tools=[RuntimeTool(name="lookup", parameters={"type": "object"})],
    )
    assert response.is_final is False
    assert response.tool_calls == [ExpectedToolCall("lookup", {"id": "42"})]
    assert seen["messages"] == [{"role": "user", "content": "lookup 42"}]


@pytest.mark.asyncio
async def test_hosting_list_pins_openrouter_requests_and_the_served_host_is_returned() -> None:
    bodies: list[dict] = []

    async def transport(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        del url, headers, timeout_s
        bodies.append(json_body)
        import httpx

        return httpx.Response(
            200,
            json={
                "id": "gen-7",
                "model": "meta-llama/llama-3.3-70b",
                "provider": "Amazon Bedrock",
                "choices": [{"message": {"content": "ok"}}],
                "usage": {"total_tokens": 4, "cost": 0.0002},
            },
        )

    client = ProviderInferenceClient(
        Settings(inference_mode="live", openrouter_api_key="sk-test"), transport=transport
    )
    record = NormalizedRecord(index=0, input="hi", expected_output="")
    pinned = ModelMeta(
        model_id="m1",
        display_name="Llama",
        provider_id="openrouter",
        inference_id="meta-llama/llama-3.3-70b",
        hosting_only=["amazon-bedrock"],
    )
    response = await client.infer(record=record, model=pinned, run_index=0)
    assert bodies[-1]["provider"] == {"only": ["amazon-bedrock"], "allow_fallbacks": False}
    assert (response.provider, response.generation_id, response.served_model) == (
        "Amazon Bedrock",
        "gen-7",
        "meta-llama/llama-3.3-70b",
    )
    assert response.cost == 0.0002 and response.cost_from_provider

    await client.infer(
        record=record, model=pinned.model_copy(update={"hosting_only": None}), run_index=0
    )
    assert "provider" not in bodies[-1]

    # A direct (non-OpenRouter) adapter has one host: no routing is sent.
    await client.infer(
        record=record,
        model=pinned.model_copy(
            update={
                "adapter": "openai-compatible",
                "api_key": "k",
                "api_base_url": "https://llm.example/v1",
            }
        ),
        run_index=0,
    )
    assert "provider" not in bodies[-1]
