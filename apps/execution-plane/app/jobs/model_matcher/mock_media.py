"""Sample image, audio, and video payloads for the mock model runner."""

from __future__ import annotations

import base64
import math
import struct
from pathlib import Path
from urllib.parse import quote

from app.contracts.schemas import GeneratedAsset

_CLIP_PATH = Path(__file__).with_name("fixtures") / "mock-clip.mp4"
_VIDEO_DATA_URI = "data:video/mp4;base64," + base64.b64encode(_CLIP_PATH.read_bytes()).decode("ascii")

_MEDIA_KINDS = ("image", "audio", "video")


def media_kinds(output_modalities: list[str] | None) -> list[str]:
    """Kinds other than text, in request order. Missing modalities means text only."""
    if not output_modalities:
        return []
    return [kind for kind in output_modalities if kind in _MEDIA_KINDS]


def mock_assets(kinds: list[str], prompt: str) -> list[GeneratedAsset]:
    excerpt = _excerpt(prompt)
    assets: list[GeneratedAsset] = []
    for kind in kinds:
        if kind == "image":
            assets.append(
                GeneratedAsset(
                    kind="image",
                    url=_svg_data_uri(excerpt, "MOCK IMAGE", "Generated image"),
                    mime_type="image/svg+xml",
                    alt=excerpt or "Mock image",
                )
            )
        elif kind == "audio":
            assets.append(
                GeneratedAsset(
                    kind="audio",
                    url=_wav_data_uri(),
                    mime_type="audio/wav",
                    alt=excerpt or "Mock audio",
                )
            )
        elif kind == "video":
            assets.append(
                GeneratedAsset(
                    kind="video",
                    url=_VIDEO_DATA_URI,
                    mime_type="video/mp4",
                    alt=excerpt or "Mock video",
                    poster_url=_svg_data_uri(excerpt, "MOCK VIDEO", "Generated video"),
                )
            )
    return assets


def _excerpt(prompt: str) -> str:
    compact = " ".join(prompt.split())
    return compact[:160]


def _xml(text: str) -> str:
    return (
        text.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
    )


def _wrap(text: str, width: int = 46) -> list[str]:
    words = text.split()
    if not words:
        return []
    lines: list[str] = []
    current = ""
    for word in words:
        candidate = word if not current else f"{current} {word}"
        if len(candidate) > width and current:
            lines.append(current)
            current = word
        else:
            current = candidate
        if len(lines) == 4:
            break
    if current and len(lines) < 4:
        lines.append(current)
    return lines


def _svg_data_uri(prompt: str, label: str, title: str) -> str:
    lines = _wrap(prompt) or ["Sample response"]
    text = "".join(
        f'<text x="40" y="{168 + index * 28}" fill="#e2e8f0" font-size="18" '
        f'font-family="ui-sans-serif, system-ui, sans-serif">{_xml(line)}</text>'
        for index, line in enumerate(lines)
    )
    svg = (
        '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360" viewBox="0 0 640 360">'
        "<defs><linearGradient id=\"g\" x1=\"0\" y1=\"0\" x2=\"1\" y2=\"1\">"
        '<stop offset="0" stop-color="#1e293b"/>'
        '<stop offset="1" stop-color="#0f766e"/>'
        "</linearGradient></defs>"
        '<rect width="640" height="360" fill="url(#g)"/>'
        f'<text x="40" y="72" fill="#99f6e4" font-size="14" letter-spacing="2" '
        f'font-family="ui-sans-serif, system-ui, sans-serif">{_xml(label)}</text>'
        f'<text x="40" y="118" fill="#ffffff" font-size="28" '
        f'font-family="ui-sans-serif, system-ui, sans-serif">{_xml(title)}</text>'
        f"{text}</svg>"
    )
    return "data:image/svg+xml;charset=utf-8," + quote(svg)


def _wav_data_uri() -> str:
    rate = 8000
    seconds = 0.7
    frequency = 440
    count = int(rate * seconds)
    pcm = bytearray()
    for index in range(count):
        fade = min(1.0, index / 240, (count - index) / 240)
        sample = int(fade * 12000 * math.sin(2 * math.pi * frequency * index / rate))
        pcm += struct.pack("<h", max(-32767, min(32767, sample)))
    header = (
        b"RIFF"
        + struct.pack("<I", 36 + len(pcm))
        + b"WAVEfmt "
        + struct.pack("<IHHIIHH", 16, 1, 1, rate, rate * 2, 2, 16)
        + b"data"
        + struct.pack("<I", len(pcm))
    )
    return "data:audio/wav;base64," + base64.b64encode(header + pcm).decode("ascii")
