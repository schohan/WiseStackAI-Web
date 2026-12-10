"""OpenRouter chat/completions client for Quick Compare."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any

import httpx

from app.config import Settings
from app.contracts.schemas import ProviderUsage
from app.providers.anthropic_messages import anthropic_content
from app.providers.llm_routing import LlmRoute, content_for_route, empty_reply_message


class OpenRouterChatError(Exception):
    def __init__(self, message: str, status: int | None = None, *, permanent: bool = False) -> None:
        super().__init__(message)
        self.status = status
        # Retrying would fail the same way, whatever the status says.
        self.permanent = permanent


@dataclass(frozen=True)
class ChatCompletionResult:
    text: str
    latency_ms: int
    token_count: int
    usage: ProviderUsage | None = None
    images: tuple[str, ...] = ()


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


def _message_from_payload(payload: Any) -> dict[str, Any] | None:
    if not isinstance(payload, dict):
        return None
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices:
        return None
    first = choices[0]
    if not isinstance(first, dict):
        return None
    message = first.get("message")
    return message if isinstance(message, dict) else None


def _content_from_payload(payload: Any) -> str | None:
    message = _message_from_payload(payload)
    if message is None:
        return None
    content = message.get("content")
    if isinstance(content, str):
        return content
    if isinstance(content, list):
        parts: list[str] = []
        for part in content:
            if isinstance(part, dict) and isinstance(part.get("text"), str):
                parts.append(part["text"])
        joined = "\n".join(part for part in parts if part).strip()
        return joined or None
    return None


def _image_urls(value: Any) -> list[str]:
    if not isinstance(value, list):
        return []
    urls: list[str] = []
    for item in value:
        if not isinstance(item, dict):
            continue
        image_url = item.get("image_url")
        if isinstance(image_url, dict) and isinstance(image_url.get("url"), str):
            urls.append(image_url["url"])
        elif isinstance(item.get("url"), str) and item.get("type") in {"image_url", "image"}:
            urls.append(item["url"])
    return urls


def images_from_payload(payload: Any) -> list[str]:
    message = _message_from_payload(payload)
    if message is None:
        return []
    urls = _image_urls(message.get("images"))
    content = message.get("content")
    if isinstance(content, list):
        for part in content:
            if isinstance(part, dict) and part.get("type") in {"image_url", "image"}:
                urls.extend(_image_urls([part]))
    return urls


def mime_from_image_url(url: str) -> str | None:
    if not url.startswith("data:image/"):
        return None
    header = url.split(",", 1)[0]
    if ";" not in header:
        return None
    return header[5 : header.index(";")] or None


def _optional_int(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return max(0, round(value))


def _optional_float(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    if value < 0:
        return None
    return float(value)


def _optional_text(value: Any) -> str | None:
    if not isinstance(value, str):
        return None
    trimmed = value.strip()
    return trimmed or None


def _provider_name(value: Any) -> str | None:
    if isinstance(value, str):
        return _optional_text(value)
    if isinstance(value, dict):
        return _optional_text(value.get("name")) or _optional_text(value.get("id"))
    return None


def _first_choice(payload: dict[str, Any]) -> dict[str, Any] | None:
    choices = payload.get("choices")
    if not isinstance(choices, list) or not choices or not isinstance(choices[0], dict):
        return None
    return choices[0]


def usage_from_payload(payload: Any) -> ProviderUsage | None:
    if not isinstance(payload, dict):
        return None
    raw_usage = payload.get("usage")
    usage = raw_usage if isinstance(raw_usage, dict) else {}
    prompt_details = usage.get("prompt_tokens_details")
    completion_details = usage.get("completion_tokens_details")
    prompt_details = prompt_details if isinstance(prompt_details, dict) else {}
    completion_details = completion_details if isinstance(completion_details, dict) else {}
    choice = _first_choice(payload)
    parsed = ProviderUsage(
        prompt_tokens=_optional_int(usage.get("prompt_tokens")),
        completion_tokens=_optional_int(usage.get("completion_tokens")),
        total_tokens=_optional_int(usage.get("total_tokens")),
        cached_tokens=_optional_int(prompt_details.get("cached_tokens")),
        reasoning_tokens=_optional_int(completion_details.get("reasoning_tokens")),
        cost_usd=_optional_float(
            usage.get("cost") if usage.get("cost") is not None else usage.get("cost_usd")
        ),
        finish_reason=_optional_text(choice.get("finish_reason")) if choice else None,
        native_finish_reason=_optional_text(choice.get("native_finish_reason")) if choice else None,
        generation_id=_optional_text(payload.get("id")),
        model=_optional_text(payload.get("model")),
        provider=_provider_name(payload.get("provider")),
    )
    if parsed.model_dump(exclude_none=True):
        return parsed
    return None


def _token_count_from_payload(payload: Any) -> int:
    usage = usage_from_payload(payload)
    if usage is None:
        return 0
    if usage.total_tokens is not None:
        return usage.total_tokens
    if usage.completion_tokens is not None:
        return usage.completion_tokens
    return 0


def openrouter_provider_routing(hosting_only: list[str] | None) -> dict[str, Any] | None:
    """OpenRouter provider routing for an org hosting list: only those hosts, never a fallback."""
    hosts = [host for host in (hosting_only or []) if isinstance(host, str) and host.strip()]
    if not hosts:
        return None
    return {"only": hosts, "allow_fallbacks": False}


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
    model: str | None = None,
    prompt: str,
    context: str | None = None,
    abort_event: asyncio.Event | None = None,
    transport: ChatTransport | None = None,
    api_key: str | None = None,
    chat_url: str | None = None,
    allow_plain_model_id: bool = False,
    anthropic: bool = False,
    temperature: float | None = None,
    max_tokens: int | None = None,
    modalities: list[str] | None = None,
    attachments: list[dict[str, Any]] | None = None,
    hosting_only: list[str] | None = None,
    route: LlmRoute | None = None,
) -> ChatCompletionResult:
    """`attachments` are OpenAI-style content parts (images, files) sent after the prompt.

    `hosting_only` pins an OpenRouter request to those hosts with fallbacks off. It is ignored for
    Anthropic and other direct adapters, which have one host.

    `route` (from `llm_router`) supplies model, key, URL, wire format, hosting and timeout in
    one value, and takes precedence over those individual arguments.
    """
    timeout_s = max(1.0, settings.openrouter_timeout_ms / 1000)
    if route is not None:
        model, api_key, chat_url = route.model, route.api_key, route.url
        allow_plain_model_id, anthropic = route.plain_model_id, route.anthropic
        hosting_only, timeout_s = route.hosting_only, route.timeout_s
    if not model:
        raise OpenRouterChatError("Model id is required")
    if not allow_plain_model_id and not anthropic and not is_openrouter_model_id(model):
        raise OpenRouterChatError("Model id is not an OpenRouter id")
    key = api_key if api_key is not None else (settings.openrouter_api_key or "")
    if not key.strip():
        raise OpenRouterChatError("API key is not configured for this provider")

    user_content: str | list[dict[str, Any]] = (
        [{"type": "text", "text": prompt}, *attachments] if attachments else prompt
    )
    if route is not None:
        user_content = content_for_route(user_content, route)
    messages: list[dict[str, Any]] = []
    trimmed_context = (context or "").strip()
    if trimmed_context:
        messages.append({"role": "system", "content": trimmed_context})
    messages.append({"role": "user", "content": user_content})

    if anthropic:
        headers = {
            "x-api-key": key,
            "anthropic-version": "2023-06-01",
            "content-type": "application/json",
        }
        body: dict[str, Any] = {
            "model": model,
            "max_tokens": max_tokens if max_tokens is not None else 1024,
            "messages": [{"role": "user", "content": anthropic_content(user_content)}],
        }
        if temperature is not None:
            body["temperature"] = temperature
        trimmed_context = (context or "").strip()
        if trimmed_context:
            body["system"] = trimmed_context
    else:
        headers = {
            "authorization": f"Bearer {key}",
            "content-type": "application/json",
            "http-referer": settings.openrouter_http_referer,
            "x-title": settings.openrouter_app_title,
        }
        body = {
            "model": model,
            "messages": messages,
            "usage": {"include": True},
        }
        if temperature is not None:
            body["temperature"] = temperature
        if max_tokens is not None:
            body["max_tokens"] = max_tokens
        if modalities:
            body["modalities"] = modalities
        routing = openrouter_provider_routing(hosting_only)
        if routing and not allow_plain_model_id:
            body["provider"] = routing
        if route is not None:
            body.update(route.extra_body)
    send = transport or _default_transport
    started = asyncio.get_running_loop().time()
    url = chat_url or settings.openrouter_chat_url

    async def _send() -> httpx.Response:
        return await send(
            url,
            body,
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
        if route is not None:
            raise OpenRouterChatError(
                route.timeout_message(), permanent=route.timeout_is_permanent
            ) from err
        raise OpenRouterChatError("Request timed out") from err
    except httpx.HTTPError as err:
        raise OpenRouterChatError(str(err) or "OpenRouter request failed") from err

    latency_ms = round((asyncio.get_running_loop().time() - started) * 1000)
    raw = response.text or ""
    if response.status_code >= 400:
        raise OpenRouterChatError(
            _error_message_from_body(raw, response.status_code), response.status_code
        )

    try:
        payload = response.json() if raw else {}
    except ValueError as err:
        raise OpenRouterChatError("OpenRouter returned invalid JSON") from err

    if anthropic and isinstance(payload, dict):
        blocks = payload.get("content")
        parts: list[str] = []
        if isinstance(blocks, list):
            for block in blocks:
                if isinstance(block, dict) and isinstance(block.get("text"), str):
                    parts.append(block["text"])
        text = "\n".join(part for part in parts if part).strip()
    else:
        text = (_content_from_payload(payload) or "").strip()
    images = tuple(images_from_payload(payload))
    if not text and not images:
        raise OpenRouterChatError(empty_reply_message(payload))

    parsed_usage = usage_from_payload(payload)
    return ChatCompletionResult(
        text=text,
        latency_ms=latency_ms,
        token_count=_token_count_from_payload(payload),
        usage=parsed_usage,
        images=images,
    )
