"""Text-to-image matcher output comes from OpenRouter, not the mock media helper."""

from __future__ import annotations

import asyncio

import pytest

from app.config import Settings
from app.contracts.schemas import QuickCompareRunModel
from app.jobs.quick_compare import mock_media
from app.jobs.quick_compare.quick_compare_live_runner import (
    create_openrouter_chat_fn,
    published_error_message,
)
from app.providers.openrouter_chat import ChatCompletionResult


def _settings() -> Settings:
    return Settings(
        openrouter_api_key="sk-test",
        openrouter_chat_url="https://openrouter.ai/api/v1/chat/completions",
        openrouter_timeout_ms=5_000,
    )


@pytest.mark.asyncio
async def test_text_to_image_stores_an_image_asset(monkeypatch: pytest.MonkeyPatch) -> None:
    def refuse_mock(*_args: object, **_kwargs: object) -> None:
        raise AssertionError("mock media must not supply the example image")

    monkeypatch.setattr(mock_media, "mock_assets", refuse_mock)

    captured: dict[str, object] = {}

    async def fake_chat(**kwargs: object) -> ChatCompletionResult:
        captured.update(kwargs)
        return ChatCompletionResult(
            text="",
            latency_ms=12,
            token_count=0,
            images=("data:image/png;base64,aaaa",),
        )

    monkeypatch.setattr(
        "app.jobs.quick_compare.quick_compare_live_runner.chat_completion",
        fake_chat,
    )
    chat = create_openrouter_chat_fn(
        _settings(),
        asyncio.Event(),
        models=[
            QuickCompareRunModel(
                inference_id="black-forest-labs/flux",
                output_modalities=["image"],
            )
        ],
    )
    output = await chat("black-forest-labs/flux", "a matte black mug", None)
    assert captured["modalities"] == ["image"]
    assert output.text is None
    assert output.assets is not None
    assert output.assets[0].kind == "image"
    assert output.assets[0].url == "data:image/png;base64,aaaa"
    assert output.assets[0].mime_type == "image/png"
    assert published_error_message([output]) is None
