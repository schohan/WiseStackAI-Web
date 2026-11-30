"""Document Q&A cases: chunking, the question mix, and contexts with distractor chunks.

A case's context is its answer chunk(s) shuffled among distractor chunks from the same
documents, like a real retriever returns. Retrieval stays fixed per case so every model sees
the same chunks. An unanswerable case leaves out the chunk its question came from.
"""

from __future__ import annotations

import random
import re
import zipfile
from dataclasses import dataclass
from io import BytesIO
from typing import Literal
from xml.etree import ElementTree

QuestionType = Literal["lookup", "multi_hop", "unanswerable"]

CHUNK_TARGET_CHARS = 800
UNANSWERABLE_REFERENCE = "The provided context does not contain the answer."

_WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
_SENTENCE_END = re.compile(r"(?<=[.!?])\s+")


def extract_docx_text(content: bytes) -> str:
    """Paragraph text from a .docx file (the body XML), without extra dependencies."""
    with zipfile.ZipFile(BytesIO(content)) as archive:
        xml = archive.read("word/document.xml")
    root = ElementTree.fromstring(xml)
    paragraphs = []
    for paragraph in root.iter(f"{_WORD_NS}p"):
        text = "".join(node.text or "" for node in paragraph.iter(f"{_WORD_NS}t"))
        if text.strip():
            paragraphs.append(text.strip())
    return "\n\n".join(paragraphs)


def _split_long(paragraph: str, target: int) -> list[str]:
    pieces: list[str] = []
    current = ""
    for sentence in _SENTENCE_END.split(paragraph):
        if current and len(current) + len(sentence) + 1 > target:
            pieces.append(current)
            current = sentence
        else:
            current = f"{current} {sentence}".strip()
    if current:
        pieces.append(current)
    # A single sentence longer than the target is cut hard so no chunk grows unbounded.
    return [piece[i : i + target * 2] for piece in pieces for i in range(0, len(piece), target * 2)]


def chunk_text(text: str, target: int = CHUNK_TARGET_CHARS) -> list[str]:
    """Split on paragraphs, merging short ones up to about `target` characters."""
    paragraphs = [re.sub(r"\s+", " ", block).strip() for block in re.split(r"\n\s*\n", text)]
    if len([p for p in paragraphs if p]) <= 1:
        # Text without blank lines (common from PDFs): fall back to single line breaks.
        paragraphs = [re.sub(r"\s+", " ", line).strip() for line in text.splitlines()]
    chunks: list[str] = []
    current = ""
    for paragraph in paragraphs:
        if not paragraph:
            continue
        if len(paragraph) > target:
            if current:
                chunks.append(current)
                current = ""
            chunks.extend(_split_long(paragraph, target))
            continue
        if current and len(current) + len(paragraph) + 1 > target:
            chunks.append(current)
            current = paragraph
        else:
            current = f"{current}\n{paragraph}" if current else paragraph
    if current:
        chunks.append(current)
    return chunks


def question_mix(total: int, unanswerable_share: float, multi_hop_share: float, chunk_count: int) -> list[QuestionType]:
    """Question types for `total` cases, spread through the list rather than bunched at the end."""
    if total <= 0:
        return []
    unanswerable = round(total * unanswerable_share)
    multi_hop = round(total * multi_hop_share) if chunk_count >= 2 else 0
    multi_hop = min(multi_hop, total - unanswerable)
    counts: dict[QuestionType, int] = {
        "lookup": total - unanswerable - multi_hop,
        "multi_hop": multi_hop,
        "unanswerable": unanswerable,
    }
    mix: list[QuestionType] = []
    placed: dict[QuestionType, int] = {key: 0 for key in counts}
    for position in range(total):
        # Pick the type furthest behind its share at this point (largest remainder spreading).
        kind = max(
            counts,
            key=lambda key: (counts[key] * (position + 1) / total - placed[key], counts[key]),
        )
        mix.append(kind)
        placed[kind] += 1
    return mix


@dataclass(frozen=True)
class QaTask:
    question_type: QuestionType
    source_chunks: tuple[int, ...]
    """Indexes into the document's chunks that the question is written from."""


def plan_tasks(mix: list[QuestionType], chunk_count: int, rng: random.Random) -> list[QaTask]:
    """Pick source chunks per question, cycling through the document so questions spread out."""
    if chunk_count == 0:
        return []
    order = list(range(chunk_count))
    rng.shuffle(order)
    tasks: list[QaTask] = []
    cursor = 0

    def next_chunk() -> int:
        nonlocal cursor
        chunk = order[cursor % chunk_count]
        cursor += 1
        return chunk

    for kind in mix:
        if kind == "multi_hop":
            first = next_chunk()
            second = next_chunk()
            if second == first:
                second = (first + 1) % chunk_count
            tasks.append(QaTask(kind, tuple(sorted((first, second)))))
        else:
            tasks.append(QaTask(kind, (next_chunk(),)))
    return tasks


def assemble_context(
    task: QaTask,
    document: int,
    documents: list[list[str]],
    size: int,
    rng: random.Random,
) -> tuple[list[str], list[int]]:
    """The case's chunks and the positions of its answer chunks within them.

    Distractors come from the same document first, then from the other documents.
    An unanswerable case drops its source chunk, so no chunk holds the answer.
    """
    source = set(task.source_chunks)
    answers = [] if task.question_type == "unanswerable" else [documents[document][i] for i in task.source_chunks]
    same_doc = [chunk for i, chunk in enumerate(documents[document]) if i not in source]
    other_docs = [chunk for d, chunks in enumerate(documents) if d != document for chunk in chunks]
    rng.shuffle(same_doc)
    rng.shuffle(other_docs)
    distractors = (same_doc + other_docs)[: max(0, size - len(answers))]
    tagged = [(True, chunk) for chunk in answers] + [(False, chunk) for chunk in distractors]
    rng.shuffle(tagged)
    return [chunk for _, chunk in tagged], [i for i, (is_answer, _) in enumerate(tagged) if is_answer]


def task_prompt(tasks: list[QaTask], chunks: list[str], source_name: str | None) -> str:
    """One prompt per document: numbered passages and one instruction per question, in order."""
    used = sorted({i for task in tasks for i in task.source_chunks})
    lines = [
        "You write test questions for a document question-answering benchmark.",
        f"The passages come from {source_name or 'a document'}.",
        f"Write exactly {len(tasks)} questions, one per task, in the order given.",
        'Return a JSON array of objects with string keys "input" (the question) and '
        '"expected_output" (a short, complete answer). Use only the passages.',
        "",
        "Tasks:",
    ]
    for number, task in enumerate(tasks, start=1):
        labels = [f"P{i + 1}" for i in task.source_chunks]
        if task.question_type == "multi_hop":
            lines.append(f"{number}. A question that needs both {labels[0]} and {labels[1]} to answer; neither passage alone is enough.")
        elif task.question_type == "unanswerable":
            lines.append(f"{number}. A specific question about a detail stated only in {labels[0]}. Do not mention the passage.")
        else:
            lines.append(f"{number}. A question answered fully by {labels[0]}.")
    lines.extend(["", "Passages:"])
    lines.extend(f"P{i + 1}: {chunks[i]}" for i in used)
    return "\n".join(lines)
