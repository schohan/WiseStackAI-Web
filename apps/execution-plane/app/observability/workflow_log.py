"""Correlation fields for one user workflow.

A support search on org_id plus run_id or job_id should show the accept,
the run, and the finish without reading prompt or dataset text.
"""

from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import structlog


def sample_count(dataset: dict[str, Any] | None) -> int:
    if not isinstance(dataset, dict):
        return 0
    samples = dataset.get("samples")
    if isinstance(samples, list):
        return len(samples)
    return 0


def bind_workflow(**fields: object) -> dict[str, Any]:
    clean = {key: value for key, value in fields.items() if value is not None}
    return structlog.contextvars.bind_contextvars(**clean)


def reset_workflow(tokens: dict[str, Any]) -> None:
    if tokens:
        structlog.contextvars.reset_contextvars(**tokens)


@contextmanager
def workflow_scope(**fields: object) -> Iterator[None]:
    tokens = bind_workflow(**fields)
    try:
        yield
    finally:
        reset_workflow(tokens)
