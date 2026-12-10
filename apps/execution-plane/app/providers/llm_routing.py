"""Where each LLM call goes: one router decides the URL, model id, key and wire format.

Every live call site (Quick Compare, benchmarks, judges, synthesis, embeddings) asks
`llm_router(settings)` for a route instead of working it out itself, so switching where
calls go means adding a router here, not touching the call sites.

- `CatalogRouter` (default) sends each catalog model to its own provider: OpenRouter,
  Anthropic, or an OpenAI-compatible base URL.
- `LocalOverrideRouter` (EXEC_LLM_OVERRIDE_URL set) sends every call to one
  OpenAI-compatible server, e.g. Ollama, vLLM or LM Studio on the local network.
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any, Literal, Protocol

import httpx
import structlog

from app.config import Settings, llm_override_active
from app.providers.document_text import extract_text

logger = structlog.get_logger()

ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages"
LOCAL_OVERRIDE_API_KEY = "local-override"

RouteKind = Literal["chat", "embeddings"]
ModelLister = Callable[[str, float], Awaitable[list[str]]]


@dataclass(frozen=True)
class LlmTarget:
    """The catalog model a caller wants to reach."""

    inference_id: str
    adapter: str | None = None
    api_key: str | None = None
    api_base_url: str | None = None
    provider_slug: str | None = None
    hosting_only: list[str] | None = None


@dataclass(frozen=True)
class LlmRoute:
    """Where to send one call and in which wire format."""

    url: str
    model: str
    api_key: str
    adapter: str  # openrouter | anthropic | openai-compatible: decides the wire format
    timeout_s: float
    hosting_only: list[str] | None = None
    overridden: bool = False
    # The server takes only text and image parts (Ollama, vLLM): attached documents are sent
    # as their extracted text instead of as `file` parts.
    files_as_text: bool = False

    @property
    def anthropic(self) -> bool:
        return self.adapter == "anthropic"

    @property
    def timeout_is_permanent(self) -> bool:
        """A local server that ran out of time will run out again: retrying only repeats the wait.

        A cloud provider may answer the retry from a faster host, so its timeouts stay retryable.
        """
        return self.overridden

    def timeout_message(self) -> str:
        if self.overridden:
            return (
                f"The local LLM server did not answer within {self.timeout_s:g}s. "
                "Raise EXEC_LLM_OVERRIDE_TIMEOUT_MS for slow models."
            )
        return "Request timed out"

    @property
    def plain_model_id(self) -> bool:
        return self.adapter == "openai-compatible"

    @property
    def extra_body(self) -> dict[str, Any]:
        """Fields added to every chat request on this route.

        Local models answer without hidden reasoning. On a CPU-bound server a reasoning model
        (qwen3, deepseek-r1) spends most of its time thinking, and the thinking can fill the
        context window before any answer is written, which leaves the reply empty.
        """
        return {"reasoning_effort": "none"} if self.overridden else {}


class LlmRouter(Protocol):
    async def route(self, target: LlmTarget, *, kind: RouteKind = "chat") -> LlmRoute: ...


def native_model_id(inference_id: str, adapter: str | None, provider_slug: str | None) -> str:
    """OpenRouter takes `vendor/model`; direct providers take the id without the vendor prefix."""
    if not adapter or adapter == "openrouter":
        return inference_id
    prefix = f"{provider_slug}/" if provider_slug else ""
    if prefix and inference_id.startswith(prefix):
        return inference_id[len(prefix) :]
    slash = inference_id.find("/")
    if slash > 0:
        return inference_id[slash + 1 :]
    return inference_id


def chat_url(adapter: str | None, api_base_url: str | None, fallback: str) -> str:
    if not api_base_url or not api_base_url.strip():
        return fallback
    base = api_base_url.strip().rstrip("/")
    if base.endswith(("/chat/completions", "/messages")):
        return base
    if adapter == "anthropic":
        return f"{base}/messages"
    return f"{base}/chat/completions"


def embeddings_url(api_base_url: str | None, chat_fallback: str) -> str:
    return f"{_api_root(api_base_url or chat_fallback)}/embeddings"


def _api_root(url: str) -> str:
    base = url.strip().rstrip("/")
    for suffix in ("/chat/completions", "/embeddings", "/models"):
        base = base.removesuffix(suffix)
    return base


class CatalogRouter:
    """Each model goes to its own provider, as the catalog describes it."""

    def __init__(self, settings: Settings) -> None:
        self._settings = settings
        self._timeout_s = max(1.0, settings.openrouter_timeout_ms / 1000)

    async def route(self, target: LlmTarget, *, kind: RouteKind = "chat") -> LlmRoute:
        adapter = target.adapter or "openrouter"
        key = target.api_key or (
            self._settings.openrouter_api_key if adapter == "openrouter" else None
        )
        fallback = self._settings.openrouter_chat_url
        if kind == "embeddings":
            url = embeddings_url(target.api_base_url, fallback)
        elif adapter == "anthropic":
            url = chat_url(adapter, target.api_base_url, ANTHROPIC_MESSAGES_URL)
        else:
            url = chat_url(adapter, target.api_base_url, fallback)
        return LlmRoute(
            url=url,
            model=native_model_id(target.inference_id, target.adapter, target.provider_slug),
            api_key=key or "",
            adapter=adapter,
            timeout_s=self._timeout_s,
            hosting_only=target.hosting_only if adapter == "openrouter" else None,
        )


async def _list_models(root: str, timeout_s: float) -> list[str]:
    async with httpx.AsyncClient(timeout=timeout_s) as client:
        response = await client.get(f"{root}/models")
        response.raise_for_status()
        rows = response.json().get("data") or []
    return [row["id"] for row in rows if isinstance(row, dict) and isinstance(row.get("id"), str)]


class LocalOverrideRouter:
    """Every call goes to one OpenAI-compatible server, whatever the catalog model.

    With `model` (EXEC_LLM_OVERRIDE_MODEL) every call, embeddings included, uses that model
    and the models the run selected are ignored. Without it, the model id is picked from what the server serves (`GET /models`): the catalog id when
    the server has a model by that name (so an alias proxy such as LiteLLM can give each
    catalog model its own local model), otherwise the first chat model it lists. Embeddings
    prefer a model whose id contains "embed".
    """

    def __init__(
        self,
        base_url: str,
        timeout_s: float,
        model: str | None = None,
        *,
        list_models: ModelLister | None = None,
    ) -> None:
        self._root = _api_root(base_url)
        self._timeout_s = timeout_s
        self._model = (model or "").strip() or None
        self._list_models = list_models or _list_models
        self._served: list[str] | None = None
        self._lock = asyncio.Lock()

    @property
    def root(self) -> str:
        return self._root

    async def served_models(self) -> list[str]:
        async with self._lock:
            if self._served is None:
                try:
                    served = await self._list_models(self._root, self._timeout_s)
                except (httpx.HTTPError, ValueError, KeyError) as err:
                    logger.warning("llm_override_model_list_failed", url=self._root, error=str(err))
                    return []
                if served:
                    self._served = served
                    logger.info("llm_override_models", url=self._root, models=served)
            return self._served or []

    async def route(self, target: LlmTarget, *, kind: RouteKind = "chat") -> LlmRoute:
        native = native_model_id(target.inference_id, target.adapter, target.provider_slug)
        return LlmRoute(
            url=f"{self._root}/{'embeddings' if kind == 'embeddings' else 'chat/completions'}",
            model=self._model
            or self._pick(await self.served_models(), target.inference_id, native, kind),
            api_key=LOCAL_OVERRIDE_API_KEY,
            adapter="openai-compatible",
            timeout_s=self._timeout_s,
            overridden=True,
            files_as_text=True,
        )

    @staticmethod
    def _pick(served: list[str], inference_id: str, native: str, kind: RouteKind) -> str:
        if not served:
            # The server would not list its models: send the catalog id and let it decide.
            return native
        for wanted in (inference_id, native):
            if wanted in served:
                return wanted
        embedders = [model for model in served if "embed" in model.lower()]
        if kind == "embeddings":
            return (embedders or served)[0]
        chat = [model for model in served if model not in embedders]
        return (chat or served)[0]


def empty_reply_message(payload: Any) -> str:
    """Why a reply had no answer: a reasoning model can use its whole budget thinking."""
    try:
        message = payload["choices"][0]["message"]
    except (KeyError, IndexError, TypeError):
        return "Empty response from model"
    if isinstance(message, dict) and (message.get("reasoning") or message.get("reasoning_content")):
        return "The model used its whole reply on reasoning and returned no answer"
    return "Empty response from model"


def content_for_route(content: Any, route: LlmRoute) -> Any:
    """Message content in a shape the route's server accepts. Only `file` parts ever change."""
    if not route.files_as_text or not isinstance(content, list):
        return content
    return [
        _file_as_text(part) if isinstance(part, dict) and part.get("type") == "file" else part
        for part in content
    ]


def _file_as_text(part: dict[str, Any]) -> dict[str, Any]:
    file = part.get("file") if isinstance(part.get("file"), dict) else {}
    name = str(file.get("filename") or "attachment")
    data_url = str(file.get("file_data") or "")
    header, _, payload = data_url.partition(",")
    mime = header.removeprefix("data:").removesuffix(";base64")
    try:
        text = extract_text(base64.b64decode(payload, validate=True), mime, name)
    except Exception as err:  # noqa: BLE001  (bad base64 or any parser error: send a note instead)
        logger.warning("llm_override_file_unreadable", file=name, error=str(err)[:200])
        text = ""
    body = text or "(no text could be extracted from this file)"
    return {"type": "text", "text": f"[Attached file: {name}]\n{body}"}


_local_routers: dict[tuple[str, float, str | None], LocalOverrideRouter] = {}


def llm_router(settings: Settings) -> LlmRouter:
    """The router for these settings. Local routers are shared so `/models` is read at most once."""
    if not llm_override_active(settings):
        return CatalogRouter(settings)
    key = (
        (settings.llm_override_url or "").strip(),
        max(1.0, settings.llm_override_timeout_ms / 1000),
        (settings.llm_override_model or "").strip() or None,
    )
    router = _local_routers.get(key)
    if router is None:
        router = LocalOverrideRouter(*key)
        _local_routers[key] = router
    return router
