"""Images and PDF pages attached to cases. Vision models receive them as message parts.

There is no OCR: reading the document is part of what users test. Files are fetched once per
run from their short-lived download links and inlined as data URLs, so providers never need to
reach the control plane or the storage bucket.
"""

from __future__ import annotations

import asyncio
import base64
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, replace
from typing import Any

import httpx

from app.jobs.benchmarks.dataset_normalizer import NormalizedRecord
from app.providers.inference_client import InferenceError, RuntimeMessage

MAX_FILE_BYTES = 20 * 1024 * 1024

FileFetch = Callable[[str], Awaitable[tuple[int, bytes]]]


@dataclass(frozen=True)
class CaseFileRef:
    name: str
    mime_type: str
    url: str


def files_of(record: NormalizedRecord) -> list[CaseFileRef]:
    return [CaseFileRef(name=name, mime_type=mime, url=url) for name, mime, url in record.files]


def file_part(file: CaseFileRef, data_url: str) -> dict[str, Any]:
    """OpenAI-style content part; OpenRouter and OpenAI-compatible adapters accept both shapes."""
    if file.mime_type.startswith("image/"):
        return {"type": "image_url", "image_url": {"url": data_url}}
    return {"type": "file", "file": {"filename": file.name, "file_data": data_url}}


def attach_parts(
    messages: list[RuntimeMessage], parts: list[dict[str, Any]]
) -> list[RuntimeMessage]:
    """Add the files to the case's user message (the last one), after its text."""
    if not parts:
        return messages
    for index in range(len(messages) - 1, -1, -1):
        message = messages[index]
        if message.role == "user":
            text = message.content if isinstance(message.content, str) else ""
            content: list[dict[str, Any]] = (
                [{"type": "text", "text": text}] if text else []
            ) + parts
            return [*messages[:index], replace(message, content=content), *messages[index + 1 :]]
    return [*messages, RuntimeMessage(role="user", content=parts)]


async def default_file_fetch(url: str) -> tuple[int, bytes]:
    async with httpx.AsyncClient(timeout=60, follow_redirects=True) as client:
        response = await client.get(url)
        return response.status_code, response.content


class CaseFileCache:
    """Fetches each file once per run, however many models and repeats use it."""

    def __init__(self, fetch: FileFetch | None = None) -> None:
        self._fetch = fetch or default_file_fetch
        self._data_urls: dict[str, asyncio.Task[str]] = {}

    async def _load(self, file: CaseFileRef) -> str:
        try:
            status, body = await self._fetch(file.url)
        except httpx.HTTPError as err:
            raise InferenceError(f"could not download {file.name}: {err}", permanent=False) from err
        if status >= 400:
            raise InferenceError(
                f"could not download {file.name} ({status})",
                permanent=400 <= status < 500,
                status=status,
            )
        if len(body) > MAX_FILE_BYTES:
            raise InferenceError(
                f"{file.name} is larger than {MAX_FILE_BYTES // (1024 * 1024)} MB", permanent=True
            )
        return f"data:{file.mime_type};base64,{base64.b64encode(body).decode('ascii')}"

    async def parts_for(self, files: list[CaseFileRef]) -> list[dict[str, Any]]:
        parts: list[dict[str, Any]] = []
        for file in files:
            task = self._data_urls.get(file.url)
            if task is None or (task.done() and task.exception() is not None):
                task = asyncio.ensure_future(self._load(file))
                self._data_urls[file.url] = task
            parts.append(file_part(file, await task))
        return parts
