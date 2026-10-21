"""Prometheus text metrics for job transitions."""

from __future__ import annotations

from datetime import datetime

TERMINAL = frozenset({"completed", "failed", "cancelled", "ready_for_review"})
BUCKETS = (0.5, 1, 5, 30, 60, 300, 900)


class RunMetrics:
    def __init__(self) -> None:
        self._started: dict[str, int] = {}
        self._finished: dict[tuple[str, str], int] = {}
        self._durations: dict[str, list[float]] = {}

    def record(
        self,
        *,
        kind: str,
        previous: str | None,
        status: str,
        started_at: datetime | None,
        completed_at: datetime | None,
    ) -> None:
        if previous in (None, "queued") and status not in (None, "queued"):
            self._started[kind] = self._started.get(kind, 0) + 1
        if status in TERMINAL and previous not in TERMINAL:
            key = (kind, status)
            self._finished[key] = self._finished.get(key, 0) + 1
            if started_at is not None and completed_at is not None:
                seconds = max(0.0, (completed_at - started_at).total_seconds())
                self._durations.setdefault(kind, []).append(seconds)

    def render(self) -> str:
        lines = [
            "# HELP execution_plane_runs_started_total Jobs that left the queue",
            "# TYPE execution_plane_runs_started_total counter",
        ]
        for kind, count in sorted(self._started.items()):
            lines.append(f'execution_plane_runs_started_total{{kind="{kind}"}} {count}')
        lines.append("# HELP execution_plane_runs_finished_total Jobs that reached a terminal status")
        lines.append("# TYPE execution_plane_runs_finished_total counter")
        for (kind, status), count in sorted(self._finished.items()):
            lines.append(
                f'execution_plane_runs_finished_total{{kind="{kind}",status="{status}"}} {count}'
            )
        lines.append("# HELP execution_plane_run_duration_seconds Time from start to terminal status")
        lines.append("# TYPE execution_plane_run_duration_seconds histogram")
        for kind, samples in sorted(self._durations.items()):
            for bucket in BUCKETS:
                count = sum(1 for sample in samples if sample <= bucket)
                lines.append(
                    "execution_plane_run_duration_seconds_bucket"
                    f'{{kind="{kind}",le="{bucket}"}} {count}'
                )
            lines.append(
                "execution_plane_run_duration_seconds_bucket"
                f'{{kind="{kind}",le="+Inf"}} {len(samples)}'
            )
            total = sum(samples)
            lines.append(f'execution_plane_run_duration_seconds_sum{{kind="{kind}"}} {total}')
            lines.append(
                f'execution_plane_run_duration_seconds_count{{kind="{kind}"}} {len(samples)}'
            )
        return "\n".join(lines) + "\n"
