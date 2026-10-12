"""Provider-agnostic inference client — Phase 1 uses deterministic mock output."""

from __future__ import annotations

import hashlib
import random
import time
from dataclasses import dataclass

from app.core.dataset_normalizer import ExpectedToolCall, NormalizedRecord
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

        started = time.perf_counter()
        # Simulate small provider latency without blocking the event loop long.
        await _async_sleep_ms(rng.randint(5, 25))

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

        latency_ms = round((time.perf_counter() - started) * 1000)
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
