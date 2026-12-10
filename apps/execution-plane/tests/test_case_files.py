"""Case images reach vision models as message parts, fetched once per run."""

from __future__ import annotations

import base64
import json

import httpx
import pytest

from app.config import Settings
from app.contracts.schemas import ModelMeta
from app.jobs.benchmarks.case_files import (
    CaseFileCache,
    CaseFileRef,
    attach_parts,
    file_part,
    files_of,
)
from app.jobs.benchmarks.dataset_normalizer import DatasetNormalizer
from app.providers.anthropic_messages import anthropic_body
from app.providers.inference_client import InferenceError, ProviderInferenceClient, RuntimeMessage

PNG = b"\x89PNG\r\n\x1a\n-receipt"


def _dataset(files: list[dict[str, str]]) -> dict[str, object]:
    return {
        "samples": [
            {
                "id": "r1",
                "kind": "text_generation",
                "input": "What is the total?",
                "expected": {"type": "equals", "value": "$12.50"},
                "environment": {},
                "metadata": {},
                "tags": [],
                "files": files,
            }
        ]
    }


def test_normalizer_keeps_case_files_with_links():
    dataset = DatasetNormalizer.normalize(
        _dataset(
            [
                {
                    "fileId": "f1",
                    "name": "r.png",
                    "mimeType": "image/png",
                    "url": "http://cp/api/files/t",
                }
            ]
        )
    )
    record = dataset.records[0]
    assert files_of(record) == [
        CaseFileRef(name="r.png", mime_type="image/png", url="http://cp/api/files/t")
    ]


def test_attach_parts_adds_files_after_the_user_text():
    messages = [
        RuntimeMessage(role="system", content="Be brief."),
        RuntimeMessage(role="user", content="Total?"),
    ]
    part = file_part(CaseFileRef("r.png", "image/png", "u"), "data:image/png;base64,AA==")
    attached = attach_parts(messages, [part])
    assert attached[0] == messages[0]
    assert attached[1].content == [
        {"type": "text", "text": "Total?"},
        {"type": "image_url", "image_url": {"url": "data:image/png;base64,AA=="}},
    ]
    pdf = file_part(
        CaseFileRef("inv.pdf", "application/pdf", "u"), "data:application/pdf;base64,AA=="
    )
    assert pdf == {
        "type": "file",
        "file": {"filename": "inv.pdf", "file_data": "data:application/pdf;base64,AA=="},
    }


async def test_cache_fetches_each_file_once_and_rejects_failures():
    calls: list[str] = []

    async def fetch(url: str) -> tuple[int, bytes]:
        calls.append(url)
        return (404, b"") if url.endswith("missing") else (200, PNG)

    cache = CaseFileCache(fetch)
    file = CaseFileRef("r.png", "image/png", "http://cp/a")
    first = await cache.parts_for([file])
    await cache.parts_for([file])
    assert calls == ["http://cp/a"]
    assert first[0]["image_url"]["url"] == "data:image/png;base64," + base64.b64encode(PNG).decode()
    with pytest.raises(InferenceError, match="could not download gone.png"):
        await cache.parts_for([CaseFileRef("gone.png", "image/png", "http://cp/missing")])


def test_anthropic_body_moves_system_and_converts_parts():
    body = anthropic_body(
        model="claude-x",
        messages=[
            RuntimeMessage(role="system", content="Read receipts."),
            RuntimeMessage(
                role="user",
                content=[
                    {"type": "text", "text": "Total?"},
                    {"type": "image_url", "image_url": {"url": "data:image/png;base64,QUJD"}},
                    {
                        "type": "file",
                        "file": {
                            "filename": "i.pdf",
                            "file_data": "data:application/pdf;base64,UERG",
                        },
                    },
                ],
            ),
        ],
        temperature=0.0,
        max_tokens=None,
    )
    assert body["system"] == "Read receipts."
    assert body["max_tokens"] == 1024
    assert body["messages"] == [
        {
            "role": "user",
            "content": [
                {"type": "text", "text": "Total?"},
                {
                    "type": "image",
                    "source": {"type": "base64", "media_type": "image/png", "data": "QUJD"},
                },
                {
                    "type": "document",
                    "source": {"type": "base64", "media_type": "application/pdf", "data": "UERG"},
                },
            ],
        }
    ]


async def test_turns_send_image_parts_to_openai_style_and_anthropic_adapters():
    sent: list[tuple[str, dict[str, object], dict[str, str]]] = []

    async def transport(
        url: str, body: dict[str, object], headers: dict[str, str], timeout_s: float
    ) -> httpx.Response:
        del timeout_s
        sent.append((url, body, headers))
        if url.endswith("/messages"):
            return httpx.Response(
                200,
                json={
                    "content": [{"type": "text", "text": "$12.50"}],
                    "usage": {"input_tokens": 9, "output_tokens": 3},
                },
            )
        return httpx.Response(200, json={"choices": [{"message": {"content": "$12.50"}}]})

    client = ProviderInferenceClient(Settings(), transport=transport)
    record = DatasetNormalizer.normalize(_dataset([])).records[0]
    messages = attach_parts(
        [RuntimeMessage(role="user", content="Total?")],
        [{"type": "image_url", "image_url": {"url": "data:image/png;base64,QUJD"}}],
    )
    for adapter, base in (("openrouter", None), ("anthropic", "https://api.anthropic.com/v1")):
        model = ModelMeta(
            model_id="m",
            display_name="M",
            provider_id="p",
            inference_id="vendor/model",
            adapter=adapter,
            api_key="k",
            api_base_url=base,
        )
        response = await client.infer_turn(
            record=record, model=model, run_index=0, messages=messages, tools=[]
        )
        assert response.text == "$12.50"
    openai_body = json.loads(json.dumps(sent[0][1]))
    assert openai_body["messages"][0]["content"][1]["type"] == "image_url"
    assert sent[1][0] == "https://api.anthropic.com/v1/messages"
    assert sent[1][2]["x-api-key"] == "k"
    assert sent[1][1]["messages"][0]["content"][1]["type"] == "image"


async def test_single_shot_chat_sends_attachments_for_both_adapters():
    from app.providers.openrouter_chat import chat_completion

    sent: list[dict[str, object]] = []

    async def transport(
        url: str, body: dict[str, object], headers: dict[str, str], timeout_s: float
    ) -> httpx.Response:
        del url, headers, timeout_s
        sent.append(body)
        if "max_tokens" in body and "usage" not in body:
            return httpx.Response(200, json={"content": [{"type": "text", "text": "$12.50"}]})
        return httpx.Response(200, json={"choices": [{"message": {"content": "$12.50"}}]})

    part = {"type": "image_url", "image_url": {"url": "data:image/jpeg;base64,QUJD"}}
    for anthropic in (False, True):
        result = await chat_completion(
            settings=Settings(),
            model="openai/gpt-4o" if not anthropic else "claude-x",
            prompt="Total?",
            api_key="k",
            transport=transport,
            anthropic=anthropic,
            attachments=[part],
        )
        assert result.text == "$12.50"
    assert sent[0]["messages"][-1]["content"] == [{"type": "text", "text": "Total?"}, part]  # type: ignore[index]
    assert sent[1]["messages"][0]["content"][1] == {  # type: ignore[index]
        "type": "image",
        "source": {"type": "base64", "media_type": "image/jpeg", "data": "QUJD"},
    }
