"""Provider-agnostic inference client.

Mock mode is deterministic. Live mode calls the same HTTP chat client Model Matcher uses.
"""

from __future__ import annotations

import hashlib
import random
from dataclasses import dataclass
from typing import Any

from app.config import Settings
from app.core.dataset_normalizer import ExpectedToolCall, NormalizedRecord
from app.core.openrouter_chat import ChatTransport, OpenRouterChatError, chat_completion
from app.core.schemas import ModelMeta


@dataclass(frozen=True)
class InferenceResponse:
    text: str
    tool_calls: list[ExpectedToolCall]
    latency_ms: int
    token_count: int
    cost: float
    prompt_tokens: int | None = None
    completion_tokens: int | None = None
    cost_from_provider: bool = False


def _seed_from_key(key: str) -> int:
    digest = hashlib.sha256(key.encode()).hexdigest()
    return int(digest[:16], 16)


def _estimate_cost(meta: ModelMeta, input_text: str, output_text: str) -> float:
    tokens = round((len(input_text) + len(output_text)) / 4)
    pricing = meta.pricing or {"input1kTokens": 0.001, "output1kTokens": 0.002}
    cost = (tokens / 1000) * pricing.get("input1kTokens", 0.001) + (
        tokens / 1000
    ) * pricing.get("output1kTokens", 0.002)
    return round(cost, 6)


class MockInferenceClient:
    """Deterministic mock inference keyed by run, sample, model, and run index."""

    def __init__(self, *, run_id: str) -> None:
        self._run_id = run_id

    async def infer(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
    ) -> InferenceResponse:
        seed_key = f"{self._run_id}:{record.index}:{model.model_id}:{run_index}"
        rng = random.Random(_seed_from_key(seed_key))

        simulated_ms = rng.randint(5, 25)
        await _async_sleep_ms(simulated_ms)

        expected_tools = list(record.expected_tools)
        actual_tools: list[ExpectedToolCall] = []

        if expected_tools:
            drop_index: int | None = None
            if len(expected_tools) > 1 and rng.random() < 0.15:
                drop_index = rng.randrange(len(expected_tools))

            for index, tool in enumerate(expected_tools):
                if index == drop_index:
                    continue
                args = dict(tool.arguments)
                if rng.random() < 0.1 and args:
                    key = next(iter(args))
                    args[key] = f"{args[key]}-mutated"
                actual_tools.append(ExpectedToolCall(tool_name=tool.tool_name, arguments=args))

        words = record.expected_output.split()
        if words and not record.expected_tools:
            keep_ratio = 0.65 + rng.random() * 0.35
            kept = words[: max(1, int(len(words) * keep_ratio))]
            text = f"[Mock response from {model.display_name}] {' '.join(kept)}"
        elif record.expected_tools:
            text = f"[Mock agent from {model.display_name}] completed {len(actual_tools)} tool calls"
        else:
            text = f"[Mock response from {model.display_name}]"

        latency_ms = simulated_ms
        if model.latency_p50_ms:
            latency_ms = round(model.latency_p50_ms * (0.8 + rng.random() * 0.4))

        prompt_tokens = round(len(record.input) / 4)
        completion_tokens = round(len(text) / 4)
        token_count = prompt_tokens + completion_tokens
        cost = _estimate_cost(model, record.input, text)

        return InferenceResponse(
            text=text,
            tool_calls=actual_tools,
            latency_ms=latency_ms,
            token_count=token_count,
            cost=cost,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
        )


async def _async_sleep_ms(ms: int) -> None:
    import asyncio

    await asyncio.sleep(ms / 1000)


class InferenceError(Exception):
    def __init__(self, message: str, *, permanent: bool, status: int | None = None) -> None:
        super().__init__(message)
        self.permanent = permanent
        self.status = status


def _permanent_http(status: int | None) -> bool:
    return status is not None and 400 <= status < 500 and status != 429


def _native_model_id(inference_id: str, adapter: str | None, provider_slug: str | None) -> str:
    if not adapter or adapter == "openrouter":
        return inference_id
    prefix = f"{provider_slug}/" if provider_slug else ""
    if prefix and inference_id.startswith(prefix):
        return inference_id[len(prefix) :]
    slash = inference_id.find("/")
    if slash > 0:
        return inference_id[slash + 1 :]
    return inference_id


def _chat_url(adapter: str | None, api_base_url: str | None, fallback: str) -> str:
    if not api_base_url or not api_base_url.strip():
        return fallback
    base = api_base_url.strip().rstrip("/")
    if base.endswith("/chat/completions") or base.endswith("/messages"):
        return base
    if adapter == "anthropic":
        return f"{base}/messages"
    return f"{base}/chat/completions"


def _optional_float(value: Any) -> float | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return float(value)


def _optional_int(value: Any) -> int | None:
    if isinstance(value, bool) or not isinstance(value, int | float):
        return None
    return max(0, int(value))


def missing_api_key_message(
    inference_id: str,
    route: str,
    display_name: str | None = None,
) -> str:
    label = inference_id.strip()
    name = display_name.strip() if isinstance(display_name, str) else ""
    if name and name != label:
        label = f"{name} ({label})"
    if route == "openrouter":
        return (
            f"API key is not configured for {label}. "
            "The request is routed through OpenRouter, but no OpenRouter API key was on the request "
            "or in EXEC_OPENROUTER_API_KEY."
        )
    return f"API key is not configured for {label} ({route})."


def inference_controls(settings_bag: dict[str, Any] | None) -> tuple[float | None, int | None]:
    raw = settings_bag or {}
    temperature = _optional_float(raw.get("temperature"))
    max_tokens = _optional_int(raw.get("max_tokens"))
    if max_tokens is None:
        max_tokens = _optional_int(raw.get("maxTokens"))
    return temperature, max_tokens


class ProviderInferenceClient:
    """Live chat completion for one catalog model."""

    def __init__(
        self,
        settings: Settings,
        *,
        inference_settings: dict[str, Any] | None = None,
        transport: ChatTransport | None = None,
    ) -> None:
        self._settings = settings
        self._temperature, self._max_tokens = inference_controls(inference_settings)
        self._transport = transport

    async def complete(
        self,
        *,
        inference_id: str | None,
        adapter: str | None,
        api_key: str | None,
        api_base_url: str | None,
        provider_slug: str | None,
        prompt: str,
        context: str | None,
        display_name: str | None = None,
        run_index: int = 0,
    ) -> InferenceResponse:
        del run_index
        if not inference_id or not inference_id.strip():
            raise InferenceError("Model is missing inference_id", permanent=True)
        chosen = adapter or "openrouter"
        key = api_key
        if not key and chosen == "openrouter":
            key = self._settings.openrouter_api_key
        if not key or not key.strip():
            raise InferenceError(
                missing_api_key_message(inference_id, chosen, display_name),
                permanent=True,
            )
        try:
            result = await chat_completion(
                settings=self._settings,
                model=_native_model_id(inference_id, chosen, provider_slug),
                prompt=prompt,
                context=context,
                transport=self._transport,
                api_key=key,
                chat_url=_chat_url(chosen, api_base_url, self._settings.openrouter_chat_url),
                allow_plain_model_id=chosen == "openai-compatible",
                anthropic=chosen == "anthropic",
                temperature=self._temperature,
                max_tokens=self._max_tokens,
            )
        except OpenRouterChatError as err:
            raise InferenceError(str(err), permanent=_permanent_http(err.status), status=err.status) from err

        prompt_tokens = result.usage.prompt_tokens if result.usage else None
        completion_tokens = result.usage.completion_tokens if result.usage else None
        token_count = result.token_count or ((prompt_tokens or 0) + (completion_tokens or 0))
        priced = result.usage is not None and result.usage.cost_usd is not None
        return InferenceResponse(
            text=result.text,
            tool_calls=[],
            latency_ms=result.latency_ms,
            token_count=token_count,
            cost=result.usage.cost_usd if priced and result.usage is not None else 0.0,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cost_from_provider=priced,
        )

    async def infer(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
    ) -> InferenceResponse:
        context = "\n".join(record.context) if record.context else None
        provider_slug = getattr(model, "provider_slug", None)
        if not isinstance(provider_slug, str):
            provider_slug = None
        response = await self.complete(
            inference_id=model.inference_id,
            adapter=model.adapter,
            api_key=model.api_key,
            api_base_url=model.api_base_url,
            provider_slug=provider_slug,
            prompt=record.input,
            context=context,
            display_name=model.display_name,
            run_index=run_index,
        )
        if not response.cost_from_provider:
            response = InferenceResponse(
                text=response.text,
                tool_calls=response.tool_calls,
                latency_ms=response.latency_ms,
                token_count=response.token_count,
                cost=_estimate_cost(model, record.input, response.text),
                prompt_tokens=response.prompt_tokens,
                completion_tokens=response.completion_tokens,
                cost_from_provider=False,
            )
        return response
