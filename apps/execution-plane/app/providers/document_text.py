"""Plain text from document bytes: PDF, DOCX, or anything else read as UTF-8."""

from __future__ import annotations

import zipfile
from io import BytesIO
from xml.etree import ElementTree

_WORD_NS = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"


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


def extract_text(content: bytes, mime_type: str | None, name: str) -> str:
    mime = (mime_type or "").lower()
    if "pdf" in mime or name.lower().endswith(".pdf"):
        from pypdf import PdfReader

        reader = PdfReader(BytesIO(content))
        return "\n".join(page.extract_text() or "" for page in reader.pages).strip()
    if "wordprocessingml" in mime or name.lower().endswith(".docx"):
        return extract_docx_text(content).strip()
    return content.decode("utf-8", errors="replace").strip()
