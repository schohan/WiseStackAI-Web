"""OpenRouter chat/completions client for Model Matcher."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import Settings


class OpenRouterChatError(Exception):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


@dataclass(frozen=True)
class ChatCompletionResult:
    text: str
    latency_ms: int
    token_count: int


def is_openrouter_model_id(model_id: str) -> bool:
    return "/" in model_id and not model_id.startswith("__id/")


def _error_message_from_body(body: str, status: int) -> str:
    trimmed = body.strip()
    if not trimmed:
        return f"OpenRouter request failed ({status})"
    try:
        parsed = json.loads(trimmed)
    except json.JSONDecodeError:
        parsed = None
    if isinstance(parsed, dict):
        error = parsed.get("error")
        if isinstance(error, str) and error.strip():
            return error
        if isinstance(error, dict):
            message = error.get("message")
            if isinstance(message, str) and message.strip():
                return message
        message = parsed.get("message")
        if isinstance(message, str) and message.strip():
            return message
    return f"OpenRouter request failed ({status}): {trimmed[:200]}"


def _content_from_payload(payload: Any) -> str | None:
    if not isinstance(payload, dict):
        return None
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    first = choices[0]
    if not isinstance(first, dict):
        return None
    message = first.get("message")
    if not isinstance(message, dict):
        return None
    content = message.get("content")
    return content if isinstance(content, str) else None


def _token_count_from_payload(payload: Any) -> int:
    if not isinstance(payload, dict):
        return 0
    usage = payload.get("usage")
    if not isinstance(usage, dict):
        return 0
    total = usage.get("total_tokens")
    if isinstance(total, int | float):
        return max(0, round(total))
    completion = usage.get("completion_tokens")
    if isinstance(completion, int | float):
        return max(0, round(completion))
    return 0


ChatTransport = Callable[[str, dict[str, Any], dict[str, str], float], Awaitable[httpx.Response]]


async def _default_transport(
    url: str,
    json_body: dict[str, Any],
    headers: dict[str, str],
    timeout_s: float,
) -> httpx.Response:
    async with httpx.AsyncClient(timeout=timeout_s) as client:
        return await client.post(url, json=json_body, headers=headers)


async def chat_completion(
    *,
    settings: Settings,
    model: str,
    prompt: str,
    context: str | None = None,
    abort_event: asyncio.Event | None = None,
    transport: ChatTransport | None = None,
) -> ChatCompletionResult:
    if not is_openrouter_model_id(model):
        raise OpenRouterChatError("Model id is not an OpenRouter id")

    messages: list[dict[str, str]] = []
    trimmed_context = (context or "").strip()
    if trimmed_context:
        messages.append({"role": "system", "content": trimmed_context})
    messages.append({"role": "user", "content": prompt})

    headers = {
        "authorization": f"Bearer {settings.openrouter_api_key or ''}",
        "content-type": "application/json",
        "http-referer": settings.openrouter_http_referer,
        "x-title": settings.openrouter_app_title,
    }
    timeout_s = max(1.0, settings.openrouter_timeout_ms / 1000)
    send = transport or _default_transport
    started = asyncio.get_running_loop().time()

    async def _send() -> httpx.Response:
        return await send(
            settings.openrouter_chat_url,
            {"model": model, "messages": messages},
            headers,
            timeout_s,
        )

    try:
        if abort_event is None:
            response = await _send()
        else:
            send_task = asyncio.create_task(_send())
            abort_task = asyncio.create_task(abort_event.wait())
            done, pending = await asyncio.wait(
                {send_task, abort_task},
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
                try:
                    await task
                except asyncio.CancelledError:
                    pass
            if abort_task in done:
                raise asyncio.CancelledError
            response = send_task.result()
    except asyncio.CancelledError:
        raise
    except httpx.TimeoutException as err:
        raise OpenRouterChatError("Request timed out") from err
    except httpx.HTTPError as err:
        raise OpenRouterChatError(str(err) or "OpenRouter request failed") from err

    latency_ms = round((asyncio.get_running_loop().time() - started) * 1000)
    raw = response.text or ""
    if response.status_code >= 400:
        raise OpenRouterChatError(_error_message_from_body(raw, response.status_code), response.status_code)

    try:
        payload = response.json() if raw else {}
    except ValueError as err:
        raise OpenRouterChatError("OpenRouter returned invalid JSON") from err

    text = (_content_from_payload(payload) or "").strip()
    if not text:
        raise OpenRouterChatError("Empty response from model")

    return ChatCompletionResult(
        text=text,
        latency_ms=latency_ms,
        token_count=_token_count_from_payload(payload),
    )
