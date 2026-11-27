"""Unit tests for mock eval scenario helpers."""

from __future__ import annotations

from app.jobs.evaluations.scenarios import (
    MAX_JOB_DURATION_MS,
    MIN_JOB_DURATION_MS,
    random_job_duration_ms,
)


def test_random_job_duration_ms_within_range() -> None:
    for _ in range(100):
        duration = random_job_duration_ms()
        assert MIN_JOB_DURATION_MS <= duration <= MAX_JOB_DURATION_MS
