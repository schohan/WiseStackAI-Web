"""EXEC_LLM_OVERRIDE_URL sends every LLM call to one local OpenAI-compatible server."""

from __future__ import annotations

import asyncio
import base64
import zipfile
from io import BytesIO

import httpx
import pytest
from pydantic import ValidationError

from app.config import Settings, should_run_live_quick_compare
from app.contracts.schemas import ModelMeta, QuickCompareAttachment, QuickCompareRunModel
from app.jobs.benchmarks.dataset_normalizer import NormalizedRecord
from app.jobs.quick_compare.quick_compare_live_runner import (
    _run_quick_compare_model,
    create_openrouter_chat_fn,
)
from app.providers.inference_client import InferenceError, ProviderInferenceClient, RuntimeMessage
from app.providers.llm_routing import (
    CatalogRouter,
    LlmTarget,
    LocalOverrideRouter,
    content_for_route,
    llm_router,
)

LOCAL = "http://192.168.1.50:11434/v1"


def _lister(models: list[str], calls: list[str] | None = None):  # type: ignore[no-untyped-def]
    async def list_models(root: str, timeout_s: float) -> list[str]:
        del timeout_s
        if calls is not None:
            calls.append(root)
        return models

    return list_models


def _ok_transport(seen: list[tuple[str, dict, dict, float]]):  # type: ignore[no-untyped-def]
    async def transport(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        seen.append((url, json_body, headers, timeout_s))
        if url.endswith("/embeddings"):
            return httpx.Response(
                200, json={"data": [{"embedding": [0.1, 0.2]}], "usage": {"total_tokens": 2}}
            )
        return httpx.Response(
            200,
            json={
                "model": json_body["model"],
                "choices": [{"message": {"content": "local answer"}}],
            },
        )

    return transport


@pytest.mark.parametrize("environment", [None, "production"])
def test_override_is_refused_in_production(
    monkeypatch: pytest.MonkeyPatch, environment: str | None
) -> None:
    monkeypatch.delenv("EXEC_ENVIRONMENT", raising=False)
    kwargs = {} if environment is None else {"environment": environment}
    with pytest.raises(ValidationError, match="refused in production"):
        Settings(llm_override_url=LOCAL, **kwargs)
    assert Settings(llm_override_url="  ", **kwargs).environment == "production"


def test_override_is_refused_when_production_comes_from_env(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setenv("EXEC_ENVIRONMENT", "production")
    monkeypatch.setenv("EXEC_LLM_OVERRIDE_URL", LOCAL)
    with pytest.raises(ValidationError, match="refused in production"):
        Settings.from_env()
    monkeypatch.setenv("EXEC_ENVIRONMENT", "staging")
    assert Settings.from_env().llm_override_url == LOCAL


def test_router_is_catalog_without_override_and_shared_local_with_it() -> None:
    assert isinstance(llm_router(Settings(llm_override_url=None)), CatalogRouter)
    assert isinstance(llm_router(Settings(llm_override_url="  ")), CatalogRouter)
    first = llm_router(Settings(environment="staging", llm_override_url=LOCAL))
    assert isinstance(first, LocalOverrideRouter)
    assert llm_router(Settings(environment="staging", llm_override_url=LOCAL)) is first


async def test_catalog_router_keeps_provider_routing() -> None:
    router = CatalogRouter(Settings(openrouter_api_key="sk-or", openrouter_timeout_ms=5_000))
    openrouter = await router.route(LlmTarget(inference_id="openai/gpt-4o", hosting_only=["azure"]))
    assert (openrouter.url, openrouter.model, openrouter.api_key) == (
        "https://openrouter.ai/api/v1/chat/completions",
        "openai/gpt-4o",
        "sk-or",
    )
    assert openrouter.hosting_only == ["azure"] and openrouter.timeout_s == 5.0
    anthropic = await router.route(
        LlmTarget(
            inference_id="anthropic/claude-x",
            adapter="anthropic",
            api_key="sk-ant",
            provider_slug="anthropic",
        )
    )
    assert (anthropic.url, anthropic.model, anthropic.anthropic) == (
        "https://api.anthropic.com/v1/messages",
        "claude-x",
        True,
    )
    assert anthropic.hosting_only is None
    embed = await router.route(
        LlmTarget(
            inference_id="acme/e5",
            adapter="openai-compatible",
            api_key="k",
            api_base_url="https://acme.test/v1",
        ),
        kind="embeddings",
    )
    assert (embed.url, embed.model, embed.plain_model_id) == (
        "https://acme.test/v1/embeddings",
        "e5",
        True,
    )


async def test_local_router_picks_served_model_and_lists_once() -> None:
    calls: list[str] = []
    router = LocalOverrideRouter(
        f"{LOCAL}/chat/completions",
        90.0,
        list_models=_lister(["nomic-embed-text", "qwen2.5:14b", "gpt-4o"], calls),
    )
    anthropic = await router.route(
        LlmTarget(
            inference_id="anthropic/claude-x",
            adapter="anthropic",
            api_key="sk-ant",
            hosting_only=["x"],
        )
    )
    assert anthropic.url == f"{LOCAL}/chat/completions"
    assert (anthropic.model, anthropic.adapter, anthropic.hosting_only) == (
        "qwen2.5:14b",
        "openai-compatible",
        None,
    )
    assert anthropic.api_key and anthropic.overridden and anthropic.timeout_s == 90.0
    # A catalog model the server serves by name keeps its own local model.
    same_name = await router.route(
        LlmTarget(inference_id="openai/gpt-4o", adapter="openai-compatible")
    )
    assert same_name.model == "gpt-4o"
    embed = await router.route(
        LlmTarget(inference_id="openai/text-embedding-3-small"), kind="embeddings"
    )
    assert (embed.url, embed.model) == (f"{LOCAL}/embeddings", "nomic-embed-text")
    assert calls == [LOCAL]


async def test_override_model_is_used_for_every_call_and_skips_listing() -> None:
    calls: list[str] = []
    router = LocalOverrideRouter(
        LOCAL, 30.0, " qwen2.5:14b ", list_models=_lister(["gpt-4o", "nomic-embed-text"], calls)
    )
    targets = [
        LlmTarget(inference_id="openai/gpt-4o"),
        LlmTarget(
            inference_id="anthropic/claude-x", adapter="anthropic", provider_slug="anthropic"
        ),
    ]
    chat = [await router.route(target) for target in targets]
    embed = await router.route(
        LlmTarget(inference_id="openai/text-embedding-3-small"), kind="embeddings"
    )
    assert [route.model for route in [*chat, embed]] == ["qwen2.5:14b"] * 3
    assert embed.url == f"{LOCAL}/embeddings"
    assert calls == []


def test_override_model_setting_reaches_the_router() -> None:
    router = llm_router(
        Settings(environment="staging", llm_override_url=LOCAL, llm_override_model="llama3.1:8b")
    )
    assert isinstance(router, LocalOverrideRouter)
    assert router is not llm_router(Settings(environment="staging", llm_override_url=LOCAL))


async def test_local_router_sends_catalog_id_when_server_lists_nothing() -> None:
    async def broken(root: str, timeout_s: float) -> list[str]:
        raise httpx.ConnectError("down")

    router = LocalOverrideRouter(LOCAL, 10.0, list_models=broken)
    route = await router.route(LlmTarget(inference_id="openai/gpt-4o"))
    assert route.model == "openai/gpt-4o"


def test_override_turns_on_live_quick_compare_without_openrouter_key() -> None:
    off = Settings(
        environment="development",
        feature_openrouter_quick_compare=True,
        openrouter_api_key=None,
        llm_override_url=None,
    )
    on = off.model_copy(update={"llm_override_url": LOCAL})
    assert not should_run_live_quick_compare(off, [])
    assert should_run_live_quick_compare(on, [])
    assert not should_run_live_quick_compare(
        on.model_copy(update={"feature_openrouter_quick_compare": False}), []
    )


async def test_every_inference_path_hits_the_local_server() -> None:
    seen: list[tuple[str, dict, dict, float]] = []
    router = LocalOverrideRouter(LOCAL, 30.0, list_models=_lister(["llama3.1:8b", "bge-embed"]))
    client = ProviderInferenceClient(
        Settings(inference_mode="live", openrouter_api_key=None),
        transport=_ok_transport(seen),
        router=router,
    )
    claude = ModelMeta(
        model_id="m1",
        display_name="Claude",
        provider_id="anthropic",
        inference_id="anthropic/claude-x",
        adapter="anthropic",
    )
    record = NormalizedRecord(index=0, input="hi", expected_output="")

    infer = await client.infer(record=record, model=claude, run_index=0)
    turn = await client.infer_turn(
        record=record,
        model=claude,
        run_index=0,
        messages=[RuntimeMessage(role="user", content="hi")],
        tools=[],
    )
    await client.embed(model=claude.model_copy(update={"adapter": None}), texts=["a"])

    assert infer.text == "local answer" and infer.served_model == "llama3.1:8b"
    assert turn.text == "local answer"
    assert [url for url, *_ in seen] == [
        f"{LOCAL}/chat/completions",
        f"{LOCAL}/chat/completions",
        f"{LOCAL}/embeddings",
    ]
    assert [body["model"] for _, body, _, _ in seen] == ["llama3.1:8b", "llama3.1:8b", "bge-embed"]
    assert all("provider" not in body for _, body, _, _ in seen)
    assert all(timeout == 30.0 for *_, timeout in seen)


async def test_quick_compare_hits_the_local_server(monkeypatch: pytest.MonkeyPatch) -> None:
    router = LocalOverrideRouter(LOCAL, 30.0, list_models=_lister(["qwen2.5:14b"]))
    monkeypatch.setattr(
        "app.jobs.quick_compare.quick_compare_live_runner.llm_router", lambda _settings: router
    )
    seen: list[tuple[str, dict, dict, float]] = []
    monkeypatch.setattr("app.providers.openrouter_chat._default_transport", _ok_transport(seen))
    chat = create_openrouter_chat_fn(
        Settings(openrouter_api_key=None),
        asyncio.Event(),
        models=[QuickCompareRunModel(inference_id="openai/gpt-4o", hosting_only=["azure"])],
    )
    output = await chat("openai/gpt-4o", "hello", None)
    assert output.text == "local answer"
    url, body, _, timeout = seen[0]
    assert (url, body["model"], timeout) == (f"{LOCAL}/chat/completions", "qwen2.5:14b", 30.0)
    assert "provider" not in body


def _file_part(name: str, mime: str, body: bytes) -> dict:
    data = base64.b64encode(body).decode("ascii")
    return {"type": "file", "file": {"filename": name, "file_data": f"data:{mime};base64,{data}"}}


def _docx(text: str) -> bytes:
    ns = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
    xml = f'<?xml version="1.0"?><w:document xmlns:w="{ns}"><w:body><w:p><w:r><w:t>{text}</w:t></w:r></w:p></w:body></w:document>'
    buffer = BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("word/document.xml", xml)
    return buffer.getvalue()


def _blank_pdf() -> bytes:
    from pypdf import PdfWriter

    writer = PdfWriter()
    writer.add_blank_page(width=72, height=72)
    buffer = BytesIO()
    writer.write(buffer)
    return buffer.getvalue()


async def test_local_route_sends_attached_documents_as_text() -> None:
    local = await LocalOverrideRouter(LOCAL, 10.0, "qwen3.6:latest").route(
        LlmTarget(inference_id="openai/gpt-5.5")
    )
    image = {"type": "image_url", "image_url": {"url": "data:image/png;base64,aaaa"}}
    content = [
        {"type": "text", "text": "Summarise"},
        _file_part("notes.txt", "text/plain", b"Refunds take 14 days."),
        _file_part(
            "policy.docx",
            "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            _docx("Returns are free."),
        ),
        _file_part("scan.pdf", "application/pdf", _blank_pdf()),
        {
            "type": "file",
            "file": {"filename": "broken.pdf", "file_data": "data:application/pdf;base64,@@@"},
        },
        image,
    ]
    converted = content_for_route(content, local)
    assert converted[0] == content[0] and converted[-1] == image
    assert [part["type"] for part in converted] == ["text"] * 5 + ["image_url"]
    assert converted[1]["text"] == "[Attached file: notes.txt]\nRefunds take 14 days."
    assert converted[2]["text"] == "[Attached file: policy.docx]\nReturns are free."
    assert "no text could be extracted" in converted[3]["text"]
    assert "no text could be extracted" in converted[4]["text"]
    assert content_for_route("plain", local) == "plain"

    catalog = await CatalogRouter(Settings(openrouter_api_key="sk")).route(
        LlmTarget(inference_id="openai/gpt-5.5")
    )
    assert content_for_route(content, catalog) is content


async def test_quick_compare_attachment_reaches_local_server_as_text(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    router = LocalOverrideRouter(LOCAL, 30.0, "qwen3.6:latest")
    monkeypatch.setattr(
        "app.jobs.quick_compare.quick_compare_live_runner.llm_router", lambda _settings: router
    )
    seen: list[tuple[str, dict, dict, float]] = []
    monkeypatch.setattr("app.providers.openrouter_chat._default_transport", _ok_transport(seen))

    async def fetch(url: str) -> tuple[int, bytes]:
        del url
        return 200, b"Refunds take 14 days."

    chat = create_openrouter_chat_fn(
        Settings(openrouter_api_key=None),
        asyncio.Event(),
        models=[QuickCompareRunModel(inference_id="openai/gpt-5.5")],
        attachments=[
            QuickCompareAttachment(
                name="notes.txt", mime_type="text/plain", url="https://files.test/n"
            )
        ],
        file_fetch=fetch,
    )
    await chat("openai/gpt-5.5", "How long do refunds take?", None)
    user = seen[0][1]["messages"][-1]["content"]
    assert user == [
        {"type": "text", "text": "How long do refunds take?"},
        {"type": "text", "text": "[Attached file: notes.txt]\nRefunds take 14 days."},
    ]


def _timeout_transport(calls: list[str]):  # type: ignore[no-untyped-def]
    async def transport(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        del json_body, headers, timeout_s
        calls.append(url)
        raise httpx.TimeoutException("took too long")

    return transport


async def test_quick_compare_does_not_retry_a_local_timeout(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    # A local server that ran out of time once runs out again: one attempt, then a clear error.
    router = LocalOverrideRouter(LOCAL, 30.0, model="qwen2.5:14b")
    monkeypatch.setattr(
        "app.jobs.quick_compare.quick_compare_live_runner.llm_router", lambda _settings: router
    )
    calls: list[str] = []
    monkeypatch.setattr(
        "app.providers.openrouter_chat._default_transport", _timeout_transport(calls)
    )
    abort = asyncio.Event()
    chat = create_openrouter_chat_fn(
        Settings(openrouter_api_key=None),
        abort,
        models=[QuickCompareRunModel(inference_id="openai/gpt-4o")],
    )
    output = await _run_quick_compare_model(
        store=None,
        job_id="j1",
        inference_id="openai/gpt-4o",
        prompt="hello",
        context=None,
        chat=chat,
        max_attempts=3,
        abort_event=abort,
    )
    assert len(calls) == 1
    assert (
        output.error
        and "within 30s" in output.error
        and "EXEC_LLM_OVERRIDE_TIMEOUT_MS" in output.error
    )


async def test_cloud_timeout_stays_retryable() -> None:
    route = await CatalogRouter(Settings(openrouter_api_key="k")).route(
        LlmTarget(inference_id="openai/gpt-4o")
    )
    assert not route.timeout_is_permanent and route.timeout_message() == "Request timed out"


async def test_benchmark_local_timeout_is_permanent() -> None:
    calls: list[str] = []
    router = LocalOverrideRouter(LOCAL, 30.0, model="qwen2.5:14b")
    client = ProviderInferenceClient(
        Settings(inference_mode="live", openrouter_api_key=None),
        transport=_timeout_transport(calls),
        router=router,
    )
    model = ModelMeta(
        model_id="m1", display_name="M", provider_id="openai", inference_id="openai/gpt-4o"
    )
    with pytest.raises(InferenceError) as exc:
        await client.infer(
            record=NormalizedRecord(index=0, input="hi", expected_output=""),
            model=model,
            run_index=0,
        )
    assert exc.value.permanent and "within 30s" in str(exc.value)


async def test_local_route_turns_off_hidden_reasoning_and_names_an_all_reasoning_reply(
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    router = LocalOverrideRouter(LOCAL, 30.0, "qwen3.6:latest")
    local = await router.route(LlmTarget(inference_id="openai/gpt-5.5"))
    catalog = await CatalogRouter(Settings(openrouter_api_key="sk")).route(
        LlmTarget(inference_id="openai/gpt-5.5")
    )
    assert local.extra_body == {"reasoning_effort": "none"}
    assert catalog.extra_body == {}

    seen: list[tuple[str, dict, dict, float]] = []
    client = ProviderInferenceClient(
        Settings(inference_mode="live"), transport=_ok_transport(seen), router=router
    )
    model = ModelMeta(
        model_id="m", display_name="M", provider_id="openai", inference_id="openai/gpt-5.5"
    )
    record = NormalizedRecord(index=0, input="hi", expected_output="")
    await client.infer(record=record, model=model, run_index=0)
    await client.infer_turn(
        record=record,
        model=model,
        run_index=0,
        messages=[RuntimeMessage(role="user", content="hi")],
        tools=[],
    )
    assert [body.get("reasoning_effort") for _, body, _, _ in seen] == ["none", "none"]

    async def only_reasoning(url, json_body, headers, timeout_s):  # type: ignore[no-untyped-def]
        del url, json_body, headers, timeout_s
        return httpx.Response(
            200, json={"choices": [{"message": {"content": "", "reasoning": "Let me think..."}}]}
        )

    thinking = ProviderInferenceClient(
        Settings(inference_mode="live"), transport=only_reasoning, router=router
    )
    with pytest.raises(InferenceError, match="whole reply on reasoning"):
        await thinking.infer(record=record, model=model, run_index=0)
