"""Unit tests for the OpenRouter chat client."""

from __future__ import annotations

import httpx
import pytest

from app.config import Settings
from app.core.openrouter_chat import (
    OpenRouterChatError,
    chat_completion,
    is_openrouter_model_id,
)


def _settings() -> Settings:
    return Settings(
        openrouter_api_key="sk-test",
        openrouter_chat_url="https://openrouter.ai/api/v1/chat/completions",
        openrouter_timeout_ms=5_000,
    )


@pytest.mark.asyncio
async def test_rejects_non_openrouter_ids() -> None:
    assert is_openrouter_model_id("openai/gpt-4o") is True
    assert is_openrouter_model_id("__id/abc") is False
    with pytest.raises(OpenRouterChatError, match="not an OpenRouter id"):
        await chat_completion(settings=_settings(), model="__id/abc", prompt="hi")


@pytest.mark.asyncio
async def test_success_parses_text_and_tokens() -> None:
    async def transport(url: str, json_body: dict, headers: dict[str, str], timeout_s: float):
        del url, headers, timeout_s
        assert json_body["model"] == "acme/alpha"
        assert json_body["messages"][0]["role"] == "system"
        return httpx.Response(
            200,
            json={
                "choices": [{"message": {"content": " Gravity is a force. "}}],
                "usage": {"total_tokens": 14},
            },
        )

    result = await chat_completion(
        settings=_settings(),
        model="acme/alpha",
        prompt="What is gravity?",
        context="Be brief",
        transport=transport,
    )
    assert result.text == "Gravity is a force."
    assert result.token_count == 14


@pytest.mark.asyncio
async def test_maps_http_error() -> None:
    async def transport(url: str, json_body: dict, headers: dict[str, str], timeout_s: float):
        del url, json_body, headers, timeout_s
        return httpx.Response(429, json={"error": {"message": "Rate limited"}})

    with pytest.raises(OpenRouterChatError, match="Rate limited") as exc:
        await chat_completion(settings=_settings(), model="acme/alpha", prompt="hi", transport=transport)
    assert exc.value.status == 429


@pytest.mark.asyncio
async def test_timeout_maps_to_short_error() -> None:
    async def transport(url: str, json_body: dict, headers: dict[str, str], timeout_s: float):
        del url, json_body, headers, timeout_s
        raise httpx.TimeoutException("took too long")

    with pytest.raises(OpenRouterChatError, match="Request timed out"):
        await chat_completion(settings=_settings(), model="acme/alpha", prompt="hi", transport=transport)


@pytest.mark.asyncio
async def test_empty_content() -> None:
    async def transport(url: str, json_body: dict, headers: dict[str, str], timeout_s: float):
        del url, json_body, headers, timeout_s
        return httpx.Response(200, json={"choices": [{"message": {"content": "  "}}]})

    with pytest.raises(OpenRouterChatError, match="Empty response"):
        await chat_completion(settings=_settings(), model="acme/alpha", prompt="hi", transport=transport)
