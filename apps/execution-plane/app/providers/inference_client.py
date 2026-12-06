"""Provider-agnostic inference client.

Mock mode is deterministic. Live mode calls the same HTTP chat client Quick Compare uses.
"""

from __future__ import annotations

import hashlib
import json
import random
from dataclasses import dataclass, field, replace
from typing import Any, Literal

import httpx

from app.config import Settings
from app.contracts.schemas import ModelMeta
from app.jobs.benchmarks.dataset_normalizer import (
    ExpectedToolCall,
    NormalizedRecord,
    retrieved_context_texts,
    user_query_text,
)
from app.providers.anthropic_messages import (
    anthropic_body,
    anthropic_headers,
    anthropic_text,
    anthropic_usage,
)
from app.providers.openrouter_chat import (
    ChatTransport,
    OpenRouterChatError,
    chat_completion,
    openrouter_provider_routing,
    usage_from_payload,
)


@dataclass(frozen=True)
class RuntimeMessage:
    role: Literal["system", "user", "assistant", "tool"]
    # A list holds OpenAI-style parts: text plus images or files attached to the case.
    content: str | list[dict[str, Any]]
    tool_call_id: str | None = None
    tool_calls: list[dict[str, Any]] | None = None


@dataclass(frozen=True)
class RuntimeTool:
    name: str
    description: str = ""
    parameters: dict[str, Any] | None = None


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
    is_final: bool = True
    tool_call_ids: list[str] = field(default_factory=list)
    # The host OpenRouter used, its generation id and served model, when the provider reports them.
    provider: str | None = None
    generation_id: str | None = None
    served_model: str | None = None


@dataclass(frozen=True)
class EmbeddingResponse:
    """One vector per input text, in input order."""

    vectors: list[list[float]]
    token_count: int
    cost: float
    cost_from_provider: bool = False


_MOCK_EMBEDDING_DIMENSIONS = 64


def _mock_vector(text: str, model_id: str) -> list[float]:
    """Hashed word counts, so texts that share words point the same way, plus a little noise per model."""
    vector = [0.0] * _MOCK_EMBEDDING_DIMENSIONS
    for word in text.lower().split():
        token = "".join(char for char in word if char.isalnum())
        if len(token) > 2:
            vector[_seed_from_key(token) % _MOCK_EMBEDDING_DIMENSIONS] += 1.0
    rng = random.Random(_seed_from_key(f"{model_id}:{text}"))
    return [value + rng.uniform(-0.15, 0.15) for value in vector]


def _structured_fixture(schema: dict[str, Any]) -> Any:
    kind = schema.get("type")
    if kind == "array":
        return []
    if kind == "string":
        return ""
    if kind == "number":
        return 0
    if kind == "integer":
        return 0
    if kind == "boolean":
        return False
    properties = schema.get("properties")
    if isinstance(properties, dict):
        return {
            str(name): _structured_fixture(value)
            for name, value in properties.items()
            if isinstance(value, dict)
        }
    return {}


def validate_structured_output(text: str, schema: dict[str, Any]) -> None:
    """Small, dependency-free JSON Schema subset for deterministic runtime validation."""
    try:
        value = json.loads(text)
    except json.JSONDecodeError as err:
        raise InferenceError("structured output is not valid JSON", permanent=True) from err

    def validate(value: Any, spec: dict[str, Any], path: str) -> None:
        kind = spec.get("type")
        expected_types = {
            "object": dict,
            "array": list,
            "string": str,
            "number": (int, float),
            "integer": int,
            "boolean": bool,
            "null": type(None),
        }
        expected_type = expected_types.get(kind)
        if expected_type and (
            not isinstance(value, expected_type)
            or (kind in {"number", "integer"} and isinstance(value, bool))
        ):
            raise InferenceError(f"structured output {path} must be {kind}", permanent=True)
        if isinstance(value, dict):
            required = spec.get("required")
            if isinstance(required, list):
                missing = [key for key in required if isinstance(key, str) and key not in value]
                if missing:
                    raise InferenceError(
                        f"structured output {path} missing required field(s): {', '.join(missing)}",
                        permanent=True,
                    )
            properties = spec.get("properties")
            if isinstance(properties, dict):
                for key, child in properties.items():
                    if key in value and isinstance(child, dict):
                        validate(value[key], child, f"{path}.{key}")
        if isinstance(value, list) and isinstance(spec.get("items"), dict):
            for index, child in enumerate(value):
                validate(child, spec["items"], f"{path}[{index}]")

    validate(value, schema, "$")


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
    """Deterministic test adapter keyed by run, sample, model, and run index."""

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

    async def infer_turn(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
        messages: list[RuntimeMessage],
        tools: list[RuntimeTool],
    ) -> InferenceResponse:
        """Execute deterministic fixtures without pretending to call a provider."""
        del tools
        await _async_sleep_ms(5)
        has_tool_result = any(message.role == "tool" for message in messages)
        if record.expected_tools and not has_tool_result:
            return InferenceResponse(
                text="",
                tool_calls=list(record.expected_tools),
                latency_ms=1,
                token_count=max(1, len(record.input) // 4),
                cost=0.0,
                is_final=False,
            )
        schema = record.raw_expected.get("schema")
        if record.kind == "structured_output" and isinstance(schema, dict):
            text = json.dumps(_structured_fixture(schema), separators=(",", ":"), sort_keys=True)
        elif record.expected_output:
            text = record.expected_output
        else:
            text = f"[Mock agent from {model.display_name}] complete"
        return InferenceResponse(
            text=text,
            tool_calls=[],
            latency_ms=1,
            token_count=max(1, len(text) // 4),
            cost=0.0,
            is_final=True,
        )


    async def embed(self, *, model: ModelMeta, texts: list[str]) -> EmbeddingResponse:
        await _async_sleep_ms(2)
        tokens = sum(max(1, len(text) // 4) for text in texts)
        return EmbeddingResponse(
            vectors=[_mock_vector(text, model.model_id) for text in texts],
            token_count=tokens,
            cost=round(tokens / 1000 * (model.pricing or {}).get("input1kTokens", 0.0), 6),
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
    if base.endswith(("/chat/completions", "/messages")):
        return base
    if adapter == "anthropic":
        return f"{base}/messages"
    return f"{base}/chat/completions"


def _embeddings_url(adapter: str | None, api_base_url: str | None, chat_fallback: str) -> str:
    base = (api_base_url or "").strip().rstrip("/") or chat_fallback.rstrip("/")
    for suffix in ("/chat/completions", "/embeddings"):
        base = base.removesuffix(suffix)
    del adapter
    return f"{base}/embeddings"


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

    async def infer_turn(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
        messages: list[RuntimeMessage],
        tools: list[RuntimeTool],
    ) -> InferenceResponse:
        """Call an OpenAI-compatible live provider with typed conversation turns."""
        del run_index
        inference_id = model.inference_id
        if not inference_id or not inference_id.strip():
            raise InferenceError("Model is missing inference_id", permanent=True)
        adapter = model.adapter or "openrouter"
        if adapter == "anthropic" and tools:
            raise InferenceError(
                "agent tool execution requires an OpenAI-compatible live adapter",
                permanent=True,
            )
        key = model.api_key or (self._settings.openrouter_api_key if adapter == "openrouter" else None)
        if not key or not key.strip():
            raise InferenceError(
                missing_api_key_message(inference_id, adapter, model.display_name),
                permanent=True,
            )
        if adapter == "anthropic":
            return await self._anthropic_turn(model=model, key=key, inference_id=inference_id, messages=messages)
        body: dict[str, Any] = {
            "model": _native_model_id(inference_id, adapter, model.provider_slug),
            "messages": [
                {
                    "role": message.role,
                    "content": message.content,
                    **({"tool_call_id": message.tool_call_id} if message.tool_call_id else {}),
                    **({"tool_calls": message.tool_calls} if message.tool_calls else {}),
                }
                for message in messages
            ],
            "usage": {"include": True},
        }
        if tools:
            body["tools"] = [
                {
                    "type": "function",
                    "function": {
                        "name": tool.name,
                        "description": tool.description,
                        "parameters": tool.parameters or {"type": "object"},
                    },
                }
                for tool in tools
            ]
        if self._temperature is not None:
            body["temperature"] = self._temperature
        if self._max_tokens is not None:
            body["max_tokens"] = self._max_tokens
        routing = openrouter_provider_routing(model.hosting_only) if adapter == "openrouter" else None
        if routing:
            body["provider"] = routing
        headers = {
            "authorization": f"Bearer {key}",
            "content-type": "application/json",
            "http-referer": self._settings.openrouter_http_referer,
            "x-title": self._settings.openrouter_app_title,
        }
        url = _chat_url(adapter, model.api_base_url, self._settings.openrouter_chat_url)
        timeout_s = max(1.0, self._settings.openrouter_timeout_ms / 1000)
        try:
            if self._transport is not None:
                response = await self._transport(url, body, headers, timeout_s)
            else:
                async with httpx.AsyncClient(timeout=timeout_s) as client:
                    response = await client.post(url, json=body, headers=headers)
        except httpx.TimeoutException as err:
            raise InferenceError("Request timed out", permanent=False) from err
        except httpx.HTTPError as err:
            raise InferenceError(str(err) or "Provider request failed", permanent=False) from err
        if response.status_code >= 400:
            raise InferenceError(
                f"Provider request failed ({response.status_code}): {response.text[:300]}",
                permanent=_permanent_http(response.status_code),
                status=response.status_code,
            )
        try:
            payload = response.json()
            choice = payload["choices"][0]
            message = choice["message"]
        except (KeyError, IndexError, TypeError, ValueError) as err:
            raise InferenceError("Provider returned an invalid agent response", permanent=True) from err
        content = message.get("content")
        text = content.strip() if isinstance(content, str) else ""
        tool_calls: list[ExpectedToolCall] = []
        tool_call_ids: list[str] = []
        raw_calls = message.get("tool_calls")
        if isinstance(raw_calls, list):
            for call in raw_calls:
                function = call.get("function") if isinstance(call, dict) else None
                name = function.get("name") if isinstance(function, dict) else None
                arguments = function.get("arguments") if isinstance(function, dict) else None
                if not isinstance(name, str) or not name.strip() or not isinstance(arguments, str):
                    raise InferenceError("Provider returned an invalid tool call", permanent=True)
                try:
                    parsed_arguments = json.loads(arguments)
                except json.JSONDecodeError as err:
                    raise InferenceError("Provider returned invalid tool arguments", permanent=True) from err
                if not isinstance(parsed_arguments, dict):
                    raise InferenceError("Provider tool arguments must be an object", permanent=True)
                tool_calls.append(ExpectedToolCall(name, parsed_arguments))
                call_id = call.get("id") if isinstance(call, dict) else None
                tool_call_ids.append(call_id if isinstance(call_id, str) and call_id else "")
        if not text and not tool_calls:
            raise InferenceError("Empty response from model", permanent=True)
        usage = usage_from_payload(payload)
        return InferenceResponse(
            text=text,
            tool_calls=tool_calls,
            latency_ms=0,
            token_count=(usage.total_tokens if usage and usage.total_tokens is not None else 0),
            cost=(usage.cost_usd if usage and usage.cost_usd is not None else 0.0),
            prompt_tokens=usage.prompt_tokens if usage else None,
            completion_tokens=usage.completion_tokens if usage else None,
            cost_from_provider=bool(usage and usage.cost_usd is not None),
            is_final=not tool_calls,
            tool_call_ids=tool_call_ids,
            provider=usage.provider if usage else None,
            generation_id=usage.generation_id if usage else None,
            served_model=usage.model if usage else None,
        )

    async def embed(self, *, model: ModelMeta, texts: list[str]) -> EmbeddingResponse:
        """Call an OpenAI-compatible `/embeddings` endpoint for every text in one request."""
        inference_id = model.inference_id
        if not inference_id or not inference_id.strip():
            raise InferenceError("Model is missing inference_id", permanent=True)
        adapter = model.adapter or "openrouter"
        if adapter == "anthropic":
            raise InferenceError(f"{model.display_name} has no embeddings API", permanent=True)
        key = model.api_key or (self._settings.openrouter_api_key if adapter == "openrouter" else None)
        if not key or not key.strip():
            raise InferenceError(missing_api_key_message(inference_id, adapter, model.display_name), permanent=True)
        body = {"model": _native_model_id(inference_id, adapter, model.provider_slug), "input": texts}
        headers = {
            "authorization": f"Bearer {key}",
            "content-type": "application/json",
            "http-referer": self._settings.openrouter_http_referer,
            "x-title": self._settings.openrouter_app_title,
        }
        url = _embeddings_url(adapter, model.api_base_url, self._settings.openrouter_chat_url)
        timeout_s = max(1.0, self._settings.openrouter_timeout_ms / 1000)
        try:
            if self._transport is not None:
                response = await self._transport(url, body, headers, timeout_s)
            else:
                async with httpx.AsyncClient(timeout=timeout_s) as client:
                    response = await client.post(url, json=body, headers=headers)
        except httpx.TimeoutException as err:
            raise InferenceError("Request timed out", permanent=False) from err
        except httpx.HTTPError as err:
            raise InferenceError(str(err) or "Provider request failed", permanent=False) from err
        if response.status_code >= 400:
            raise InferenceError(
                f"Embeddings request failed ({response.status_code}): {response.text[:300]}",
                permanent=_permanent_http(response.status_code),
                status=response.status_code,
            )
        try:
            payload = response.json()
            rows = sorted(payload["data"], key=lambda row: row.get("index", 0))
            vectors = [[float(value) for value in row["embedding"]] for row in rows]
        except (KeyError, TypeError, ValueError, AttributeError) as err:
            raise InferenceError(
                f"{model.display_name} returned no embeddings. Is it an embedding model?", permanent=True
            ) from err
        if len(vectors) != len(texts) or any(not vector for vector in vectors):
            raise InferenceError("Provider returned the wrong number of embeddings", permanent=True)
        usage = usage_from_payload(payload)
        return EmbeddingResponse(
            vectors=vectors,
            token_count=(usage.total_tokens if usage and usage.total_tokens is not None else 0),
            cost=(usage.cost_usd if usage and usage.cost_usd is not None else 0.0),
            cost_from_provider=bool(usage and usage.cost_usd is not None),
        )

    async def _anthropic_turn(
        self,
        *,
        model: ModelMeta,
        key: str,
        inference_id: str,
        messages: list[RuntimeMessage],
    ) -> InferenceResponse:
        """Anthropic's Messages API: system prompt as a field, images and PDFs as base64 blocks."""
        body = anthropic_body(
            model=_native_model_id(inference_id, "anthropic", model.provider_slug),
            messages=messages,
            temperature=self._temperature,
            max_tokens=self._max_tokens,
        )
        url = _chat_url("anthropic", model.api_base_url, "https://api.anthropic.com/v1/messages")
        timeout_s = max(1.0, self._settings.openrouter_timeout_ms / 1000)
        headers = anthropic_headers(key)
        try:
            if self._transport is not None:
                response = await self._transport(url, body, headers, timeout_s)
            else:
                async with httpx.AsyncClient(timeout=timeout_s) as client:
                    response = await client.post(url, json=body, headers=headers)
        except httpx.TimeoutException as err:
            raise InferenceError("Request timed out", permanent=False) from err
        except httpx.HTTPError as err:
            raise InferenceError(str(err) or "Provider request failed", permanent=False) from err
        if response.status_code >= 400:
            raise InferenceError(
                f"Provider request failed ({response.status_code}): {response.text[:300]}",
                permanent=_permanent_http(response.status_code),
                status=response.status_code,
            )
        try:
            payload = response.json()
        except ValueError as err:
            raise InferenceError("Provider returned an invalid response", permanent=True) from err
        text = anthropic_text(payload)
        if not text:
            raise InferenceError("Empty response from model", permanent=True)
        prompt_tokens, completion_tokens = anthropic_usage(payload)
        return InferenceResponse(
            text=text,
            tool_calls=[],
            latency_ms=0,
            token_count=(prompt_tokens or 0) + (completion_tokens or 0),
            cost=0.0,
            prompt_tokens=prompt_tokens,
            completion_tokens=completion_tokens,
            cost_from_provider=False,
            is_final=True,
        )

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
        temperature: float | None = None,
        attachments: list[dict[str, Any]] | None = None,
        hosting_only: list[str] | None = None,
    ) -> InferenceResponse:
        """`attachments` are OpenAI-style content parts (images, files) sent after the prompt."""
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
                temperature=self._temperature if temperature is None else temperature,
                max_tokens=self._max_tokens,
                attachments=attachments,
                hosting_only=hosting_only if chosen == "openrouter" else None,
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
            provider=result.usage.provider if result.usage else None,
            generation_id=result.usage.generation_id if result.usage else None,
            served_model=result.usage.model if result.usage else None,
        )

    async def infer(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
    ) -> InferenceResponse:
        retrieved = retrieved_context_texts(record) if record.kind == "rag" else []
        prompt = user_query_text(record) if retrieved else record.input
        context = (
            "\n\n".join(retrieved)
            if retrieved
            else ("\n".join(record.context) if record.context else None)
        )
        provider_slug = getattr(model, "provider_slug", None)
        if not isinstance(provider_slug, str):
            provider_slug = None
        response = await self.complete(
            inference_id=model.inference_id,
            adapter=model.adapter,
            api_key=model.api_key,
            api_base_url=model.api_base_url,
            provider_slug=provider_slug,
            prompt=prompt,
            context=context,
            display_name=model.display_name,
            run_index=run_index,
            hosting_only=model.hosting_only,
        )
        if not response.cost_from_provider:
            response = replace(
                response,
                cost=_estimate_cost(model, record.input, response.text),
                cost_from_provider=False,
            )
        return response
