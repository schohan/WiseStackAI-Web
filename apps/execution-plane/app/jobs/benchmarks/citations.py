"""Citations in model answers. Chunks reach the model numbered [1], [2], ... and answers cite them."""

from __future__ import annotations

import re
from dataclasses import dataclass

_CITATION = re.compile(r"\[(\d+(?:\s*,\s*\d+)*)\]")
_SENTENCE_BREAK = re.compile(r"(?<=[.!?])\s+|\n+")


def number_chunks(texts: list[str]) -> str:
    """The one format chunks are shown to models in, so answers can cite them."""
    return "\n\n".join(f"[{index}] {text}" for index, text in enumerate(texts, start=1))


@dataclass(frozen=True)
class CitedSentence:
    sentence: str
    chunks: tuple[int, ...]
    """1-based chunk numbers, as the model wrote them."""


def cited_sentences(answer: str) -> list[CitedSentence]:
    """Sentences that cite at least one chunk. A citation standing alone after a sentence
    ("... 14 days. [2]") belongs to that sentence."""
    sentences: list[str] = []
    for part in _SENTENCE_BREAK.split(answer):
        part = part.strip()
        if not part:
            continue
        if sentences and not _CITATION.sub("", part).strip(" .;,"):
            sentences[-1] = f"{sentences[-1]} {part}"
        else:
            sentences.append(part)
    cited: list[CitedSentence] = []
    for sentence in sentences:
        numbers = [int(n) for group in _CITATION.findall(sentence) for n in group.split(",")]
        if numbers:
            text = _CITATION.sub("", sentence).strip()
            cited.append(
                CitedSentence(re.sub(r"\s+([.!?,;])", r"\1", text), tuple(dict.fromkeys(numbers)))
            )
    return cited
