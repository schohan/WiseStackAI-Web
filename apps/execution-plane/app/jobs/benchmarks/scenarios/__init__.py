"""Mock eval scenario runners."""

from __future__ import annotations

import asyncio
import random
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime

import structlog

from app.contracts.schemas import EvalSubmitPayload
from app.jobs.benchmarks.job_registry import JobRegistry
from app.jobs.benchmarks.result_generator import generate_job_results

logger = structlog.get_logger()

MIN_JOB_DURATION_MS = 2 * 60 * 1000
MAX_JOB_DURATION_MS = 10 * 60 * 1000
PROGRESS_TICK_MS = 30_000

ScenarioRunner = Callable[..., Awaitable[None]]


def random_job_duration_ms() -> int:
    span = MAX_JOB_DURATION_MS - MIN_JOB_DURATION_MS
    return MIN_JOB_DURATION_MS + random.randint(0, span)


async def _sleep_ms(ms: int, abort_event: asyncio.Event) -> None:
    try:
        await asyncio.wait_for(abort_event.wait(), timeout=ms / 1000)
        raise asyncio.CancelledError("scenario aborted")
    except TimeoutError:
        return


async def run_success_scenario(
    *,
    run_id: str,
    payload: EvalSubmitPayload,
    registry: JobRegistry,
    abort_event: asyncio.Event,
    duration_ms: int,
    scenario_label: str,
) -> None:
    try:
        registry.set_status(run_id, "running", message="execution started", progress=0.0)
        elapsed = 0
        while elapsed < duration_ms:
            chunk = min(PROGRESS_TICK_MS, duration_ms - elapsed)
            await _sleep_ms(chunk, abort_event)
            elapsed += chunk
            progress = min(0.95, elapsed / duration_ms)
            registry.set_status(
                run_id,
                "running",
                progress=progress,
                message=f"evaluating ({round(progress * 100)}%)",
            )

        stored = generate_job_results(payload)
        registry.set_status(
            run_id,
            "completed",
            progress=1.0,
            message="execution finished",
            completed_at=datetime.now(UTC),
            results=stored,
        )
        logger.info(
            "scenario complete", run_id=run_id, duration_ms=duration_ms, label=scenario_label
        )
    except asyncio.CancelledError:
        registry.set_status(
            run_id,
            "cancelled",
            message="scenario aborted",
            completed_at=datetime.now(UTC),
        )
        logger.info("scenario aborted", run_id=run_id, label=scenario_label)


async def success_fast(ctx: dict) -> None:
    await run_success_scenario(
        run_id=ctx["payload"].run_id,
        payload=ctx["payload"],
        registry=ctx["registry"],
        abort_event=ctx["abort_event"],
        duration_ms=150,
        scenario_label="success-fast",
    )


async def success_realistic(ctx: dict) -> None:
    duration_ms = random_job_duration_ms()
    logger.info(
        "success-realistic scheduled",
        run_id=ctx["payload"].run_id,
        duration_ms=duration_ms,
        duration_min=round(duration_ms / 60_000, 1),
    )
    await run_success_scenario(
        run_id=ctx["payload"].run_id,
        payload=ctx["payload"],
        registry=ctx["registry"],
        abort_event=ctx["abort_event"],
        duration_ms=duration_ms,
        scenario_label="success-realistic",
    )


async def success_slow(ctx: dict) -> None:
    await run_success_scenario(
        run_id=ctx["payload"].run_id,
        payload=ctx["payload"],
        registry=ctx["registry"],
        abort_event=ctx["abort_event"],
        duration_ms=3000,
        scenario_label="success-slow",
    )


async def fail_run(ctx: dict) -> None:
    payload: EvalSubmitPayload = ctx["payload"]
    registry: JobRegistry = ctx["registry"]
    abort_event: asyncio.Event = ctx["abort_event"]
    run_id = payload.run_id

    registry.set_status(run_id, "running", progress=0.2, message="starting benchmark")
    await _sleep_ms(200, abort_event)
    registry.set_status(
        run_id,
        "failed",
        progress=0.2,
        message="mock execution failure",
        completed_at=datetime.now(UTC),
        error_message="mock_execution_failed",
    )


async def cancel_while_running(ctx: dict) -> None:
    payload: EvalSubmitPayload = ctx["payload"]
    registry: JobRegistry = ctx["registry"]
    abort_event: asyncio.Event = ctx["abort_event"]
    run_id = payload.run_id

    try:
        registry.set_status(run_id, "running", progress=0.1, message="long-running mock job")
        await _sleep_ms(30_000, abort_event)
        stored = generate_job_results(payload)
        registry.set_status(
            run_id,
            "completed",
            progress=1.0,
            completed_at=datetime.now(UTC),
            results=stored,
        )
    except asyncio.CancelledError:
        registry.set_status(
            run_id,
            "cancelled",
            message="cancelled by client",
            completed_at=datetime.now(UTC),
        )


SCENARIOS: dict[str, ScenarioRunner] = {
    "success-realistic": success_realistic,
    "success-fast": success_fast,
    "success-slow": success_slow,
    "fail-run": fail_run,
    "cancel-while-running": cancel_while_running,
}


def get_scenario(name: str) -> ScenarioRunner | None:
    return SCENARIOS.get(name)


def list_scenarios() -> list[str]:
    return sorted(SCENARIOS.keys())
