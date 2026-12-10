"""Anthropic Messages API request and response shapes for multi-turn runs.

Runtime messages use OpenAI-style roles and content parts. Anthropic takes the system prompt
as a top-level field and images or PDFs as base64 source blocks.
"""

from __future__ import annotations

import re
from typing import Any

ANTHROPIC_VERSION = "2023-06-01"
DEFAULT_MAX_TOKENS = 1024

_DATA_URL = re.compile(r"^data:([^;,]+);base64,(.*)$", re.DOTALL)


def _block(part: dict[str, Any]) -> dict[str, Any] | None:
    kind = part.get("type")
    if kind == "text" and isinstance(part.get("text"), str):
        return {"type": "text", "text": part["text"]}
    if kind == "image_url":
        url = (
            (part.get("image_url") or {}).get("url")
            if isinstance(part.get("image_url"), dict)
            else None
        )
        match = _DATA_URL.match(url) if isinstance(url, str) else None
        if match:
            return {
                "type": "image",
                "source": {"type": "base64", "media_type": match.group(1), "data": match.group(2)},
            }
        if isinstance(url, str):
            return {"type": "image", "source": {"type": "url", "url": url}}
    if kind == "file":
        data = (
            (part.get("file") or {}).get("file_data")
            if isinstance(part.get("file"), dict)
            else None
        )
        match = _DATA_URL.match(data) if isinstance(data, str) else None
        if match:
            return {
                "type": "document",
                "source": {"type": "base64", "media_type": match.group(1), "data": match.group(2)},
            }
    return None


def anthropic_content(content: str | list[dict[str, Any]]) -> str | list[dict[str, Any]]:
    if isinstance(content, str):
        return content
    return [block for part in content if (block := _block(part)) is not None]


def _text(content: str | list[dict[str, Any]]) -> str:
    if isinstance(content, str):
        return content
    return "\n".join(
        part["text"]
        for part in content
        if part.get("type") == "text" and isinstance(part.get("text"), str)
    )


def anthropic_body(
    *,
    model: str,
    messages: list[Any],
    temperature: float | None,
    max_tokens: int | None,
) -> dict[str, Any]:
    """`messages` are RuntimeMessage objects (role, content)."""
    system = "\n\n".join(
        _text(message.content) for message in messages if message.role == "system"
    ).strip()
    turns = [
        {"role": message.role, "content": anthropic_content(message.content)}
        for message in messages
        if message.role in {"user", "assistant"}
    ]
    body: dict[str, Any] = {
        "model": model,
        "max_tokens": max_tokens or DEFAULT_MAX_TOKENS,
        "messages": turns,
    }
    if system:
        body["system"] = system
    if temperature is not None:
        body["temperature"] = temperature
    return body


def anthropic_headers(api_key: str) -> dict[str, str]:
    return {
        "x-api-key": api_key,
        "anthropic-version": ANTHROPIC_VERSION,
        "content-type": "application/json",
    }


def anthropic_text(payload: Any) -> str:
    blocks = payload.get("content") if isinstance(payload, dict) else None
    if not isinstance(blocks, list):
        return ""
    return "\n".join(
        block["text"]
        for block in blocks
        if isinstance(block, dict) and isinstance(block.get("text"), str)
    ).strip()


def anthropic_usage(payload: Any) -> tuple[int | None, int | None]:
    usage = payload.get("usage") if isinstance(payload, dict) else None
    if not isinstance(usage, dict):
        return None, None
    prompt = usage.get("input_tokens")
    completion = usage.get("output_tokens")
    return (
        prompt if isinstance(prompt, int) else None,
        completion if isinstance(completion, int) else None,
    )
