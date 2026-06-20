"""Parse uploaded documents into context chunks for synthesis."""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass
class ParsedDocument:
    original_name: str
    text: str


def chunk_text(text: str, *, chunk_size: int = 1200, overlap: int = 200) -> list[str]:
    text = re.sub(r"\s+", " ", text).strip()
    if not text:
        return []
    chunks: list[str] = []
    start = 0
    while start < len(text):
        end = min(len(text), start + chunk_size)
        chunks.append(text[start:end].strip())
        if end >= len(text):
            break
        start = max(0, end - overlap)
    return [c for c in chunks if c]


def parse_plain_text(data: bytes) -> str:
    return data.decode("utf-8", errors="replace")


def document_to_contexts(doc: ParsedDocument) -> list[str]:
    return chunk_text(doc.text) or [f"Empty document: {doc.original_name}"]
