"""Evaluation runtime orchestrator.

Mock inference is the default. Live mode uses ProviderInferenceClient. Completed units
are checkpointed so a restarted worker skips them.
"""

from __future__ import annotations

import asyncio
import re
from datetime import UTC, datetime
from typing import Any, Literal, Protocol

import structlog

from app.core.dataset_normalizer import DatasetNormalizer, NormalizedRecord
from app.core.evaluation_engine import EvaluationEngine, RecordScore
from app.core.inference_client import InferenceError, InferenceResponse, MockInferenceClient
from app.core.job_registry import JobRegistry
from app.core.job_store import JobStore, StoredCheckpoint
from app.core.result_aggregator import RecordEvaluationResult, ResultAggregator
from app.core.schemas import EvalSubmitPayload, ModelMeta, StoredJobResults
from app.core.trace_recorder import TraceEvent, TraceRecorder

logger = structlog.get_logger()
MatchingMode = Literal["ordered", "flexible", "dag"]
_CREDIT_RE = re.compile(r"insufficient[_\s-]*credits?|not enough credits", re.IGNORECASE)


def is_credit_failure(message: str) -> bool:
    return bool(_CREDIT_RE.search(message))


def status_error_message(errors: list[str]) -> str:
    """Detail stored on a failed job. The control plane decides what the user sees."""
    unique: list[str] = []
    for item in errors:
        text = " ".join(item.split())
        if text and text not in unique:
            unique.append(text[:500])
    credit = next((item for item in unique if is_credit_failure(item)), None)
    if credit:
        return credit[:1000]
    if not unique:
        return "all units failed"
    return "; ".join(unique)[:1000]


class InferenceClient(Protocol):
    async def infer(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
    ) -> InferenceResponse: ...


def eval_unit_key(sample_index: int, model_id: str, run_index: int) -> str:
    return f"{sample_index}:{model_id}:{run_index}"


def _result_from_checkpoint(payload: dict[str, Any]) -> tuple[RecordEvaluationResult, RecordScore, list[TraceEvent]]:
    raw = payload.get("result")
    if not isinstance(raw, dict):
        raise ValueError("checkpoint result missing")
    scores = raw.get("scores")
    score_map = scores if isinstance(scores, dict) else {}
    result = RecordEvaluationResult(
        model_id=str(raw["model_id"]),
        sample_index=int(raw["sample_index"]),
        run_index=int(raw["run_index"]),
        input=str(raw.get("input") or ""),
        expected_output=str(raw.get("expected_output") or ""),
        actual_output=str(raw.get("actual_output") or ""),
        scores=RecordScore(scores={str(k): float(v) for k, v in score_map.items()}, matched_tools=0, expected_tools=0),
        latency_ms=int(raw.get("latency_ms") or 0),
        token_count=int(raw.get("token_count") or 0),
        cost=float(raw.get("cost") or 0),
        prompt_tokens=raw.get("prompt_tokens"),
        completion_tokens=raw.get("completion_tokens"),
    )
    events = [TraceEvent.model_validate(event) for event in payload.get("trace") or []]
    return result, result.scores, events


def _checkpoint_payload(
    result: RecordEvaluationResult,
    events: list[TraceEvent],
) -> dict[str, Any]:
    return {
        "result": {
            "model_id": result.model_id,
            "sample_index": result.sample_index,
            "run_index": result.run_index,
            "input": result.input,
            "expected_output": result.expected_output,
            "actual_output": result.actual_output,
            "scores": result.scores.scores,
            "latency_ms": result.latency_ms,
            "token_count": result.token_count,
            "cost": result.cost,
            "prompt_tokens": result.prompt_tokens,
            "completion_tokens": result.completion_tokens,
        },
        "trace": [event.model_dump(mode="json") for event in events],
    }


class EvaluationRuntime:
    def __init__(
        self,
        *,
        payload: EvalSubmitPayload,
        registry: JobRegistry,
        abort_event: asyncio.Event,
        max_concurrent_records: int = 8,
        inference: InferenceClient | None = None,
        store: JobStore | None = None,
        max_attempts: int = 3,
    ) -> None:
        self._payload = payload
        self._registry = registry
        self._abort_event = abort_event
        self._run_id = payload.run_id
        self._semaphore = asyncio.Semaphore(max_concurrent_records)
        self._recorder = TraceRecorder(payload.run_id)
        self._inference = inference or MockInferenceClient(run_id=payload.run_id)
        self._store = store
        self._max_attempts = max(1, max_attempts)
        self._cancelled = False
        self._prior_events: list[TraceEvent] = []
        self._unit_errors: list[str] = []

    async def run(self) -> StoredJobResults | None:
        run_id = self._run_id
        normalized = DatasetNormalizer.normalize(self._payload.dataset)
        issues = DatasetNormalizer.validate(normalized.records)

        if not normalized.records:
            logger.error("evaluation failed", run_id=run_id, error_message="empty_dataset")
            self._registry.set_status(
                run_id,
                "failed",
                progress=1.0,
                message="dataset normalization failed",
                completed_at=datetime.now(UTC),
                error_message="empty_dataset",
            )
            return None

        metrics = (
            self._payload.eval_config.metrics
            if self._payload.eval_config and self._payload.eval_config.metrics
            else list(EvaluationEngine.STANDARD_METRICS)
        )
        matching_mode: MatchingMode = (
            self._payload.eval_config.matching_mode
            if self._payload.eval_config and self._payload.eval_config.matching_mode
            else "ordered"
        )
        runs_per_sample = self._payload.runs_per_sample
        model_ids = self._payload.model_ids
        meta_by_id = {model.model_id: model for model in (self._payload.models or [])}

        total_units = len(normalized.records) * len(model_ids) * runs_per_sample
        per_record_scores: list[RecordScore] = []
        record_results: list[RecordEvaluationResult] = []
        settled = {
            key: checkpoint
            for key, checkpoint in (await self._settled_units()).items()
            if checkpoint.state in {"succeeded", "failed_permanent"}
        }
        failed_units = 0
        for checkpoint in settled.values():
            if checkpoint.state == "succeeded":
                result, score, events = _result_from_checkpoint(checkpoint.payload)
                record_results.append(result)
                per_record_scores.append(score)
                self._prior_events.extend(events)
            else:
                failed_units += 1
        completed_units = len(record_results)

        self._registry.set_status(
            run_id,
            "running",
            progress=min(0.99, completed_units / total_units) if total_units else 0.0,
            message=f"evaluating {completed_units}/{total_units} units",
        )
        if normalized.warnings:
            logger.warning("dataset normalization warnings", run_id=run_id, warnings=normalized.warnings)
        if issues:
            logger.warning("dataset validation issues", run_id=run_id, count=len(issues))

        try:
            tasks = [
                asyncio.create_task(
                    self._run_unit(
                        record=record,
                        model_id=model_id,
                        run_index=run_index,
                        meta_by_id=meta_by_id,
                        metrics=metrics,
                        matching_mode=matching_mode,
                    )
                )
                for record in normalized.records
                for model_id in model_ids
                for run_index in range(runs_per_sample)
                if eval_unit_key(record.index, model_id, run_index) not in settled
            ]

            pending = set(tasks)
            while pending:
                if self._abort_event.is_set():
                    self._cancelled = True
                    for task in pending:
                        task.cancel()
                    await asyncio.gather(*pending, return_exceptions=True)
                    break

                done, pending = await asyncio.wait(
                    pending,
                    return_when=asyncio.FIRST_COMPLETED,
                )
                for task in done:
                    outcome = await task
                    if outcome is None:
                        continue
                    if outcome[0] is None:
                        failed_units += 1
                        continue
                    record_result, score = outcome
                    record_results.append(record_result)
                    per_record_scores.append(score)
                    completed_units += 1
                    progress = min(0.99, completed_units / total_units) if total_units else 0.0
                    self._registry.set_status(
                        run_id,
                        "running",
                        progress=progress,
                        message=f"evaluating {completed_units}/{total_units} units",
                    )

            if self._cancelled or self._abort_event.is_set():
                self._registry.set_status(
                    run_id,
                    "cancelled",
                    progress=round(completed_units / total_units, 4) if total_units else 0.0,
                    message="evaluation cancelled",
                    completed_at=datetime.now(UTC),
                )
                return None

            if completed_units == 0:
                detail = status_error_message(self._unit_errors)
                logger.error(
                    "evaluation units failed",
                    run_id=run_id,
                    failed_units=failed_units,
                    error_message=detail,
                )
                self._registry.set_status(
                    run_id,
                    "failed",
                    progress=1.0,
                    message="evaluation failed",
                    completed_at=datetime.now(UTC),
                    error_message=detail,
                )
                return None

            run_metrics = EvaluationEngine.aggregate(per_record_scores, metrics)
            stored = ResultAggregator.build_job_results(
                per_record=record_results,
                model_ids=model_ids,
                metrics=metrics,
                run_metrics=run_metrics,
            )
            self._registry.set_trace_events(run_id, self._prior_events + self._recorder.events)
            message = "evaluation finished"
            if failed_units:
                message = f"evaluation finished with {failed_units} failed units"
            self._registry.set_status(
                run_id,
                "completed",
                progress=1.0,
                message=message,
                completed_at=datetime.now(UTC),
                results=stored,
            )
            logger.info(
                "evaluation complete",
                run_id=run_id,
                units=total_units,
                trace_events=len(self._recorder.events),
            )
            return stored
        except asyncio.CancelledError:
            self._registry.set_status(
                run_id,
                "cancelled",
                message="evaluation cancelled",
                completed_at=datetime.now(UTC),
            )
            raise
        except Exception as err:  # noqa: BLE001
            detail = str(err)[:1000]
            logger.error("evaluation runtime failed", run_id=run_id, err=detail)
            self._registry.set_status(
                run_id,
                "failed",
                message="evaluation failed",
                completed_at=datetime.now(UTC),
                error_message=detail or "evaluation_failed",
            )
            return None
        finally:
            await self._recorder.close()

    async def _run_unit(
        self,
        *,
        record: NormalizedRecord,
        model_id: str,
        run_index: int,
        meta_by_id: dict[str, ModelMeta],
        metrics: list[str],
        matching_mode: MatchingMode,
    ) -> tuple[RecordEvaluationResult, RecordScore] | tuple[None, None] | None:
        if self._abort_event.is_set():
            return None

        async with self._semaphore:
            if self._abort_event.is_set():
                return None

            meta = meta_by_id.get(model_id) or ModelMeta(
                model_id=model_id,
                display_name=model_id[-6:],
                provider_id=self._payload.agent_config.provider_id,
            )
            unit_key = eval_unit_key(record.index, model_id, run_index)
            attempt = 0
            while True:
                if self._store is not None:
                    checkpoint = await self._store.begin_attempt(self._run_id, unit_key)
                    if checkpoint.state == "succeeded":
                        result, score, events = _result_from_checkpoint(checkpoint.payload)
                        self._prior_events.extend(events)
                        return result, score
                    if checkpoint.state == "failed_permanent":
                        error = checkpoint.payload.get("error")
                        return self._note_unit_failure(
                            error if isinstance(error, str) else "unit failed",
                        )
                    attempt = checkpoint.attempt_count
                    if attempt > self._max_attempts:
                        await self._store.commit_checkpoint(
                            self._run_id,
                            unit_key,
                            "failed_permanent",
                            {"error": "attempt_budget_exceeded"},
                        )
                        return self._note_unit_failure("attempt_budget_exceeded")
                try:
                    inference = await self._inference.infer(
                        record=record,
                        model=meta,
                        run_index=run_index,
                    )
                    break
                except InferenceError as err:
                    if self._store is None or err.permanent or attempt >= self._max_attempts:
                        if self._store is not None:
                            await self._store.commit_checkpoint(
                                self._run_id,
                                unit_key,
                                "failed_permanent",
                                {"error": str(err)},
                            )
                        if self._store is None and not err.permanent:
                            raise
                        return self._note_unit_failure(str(err))
                    continue

            step_base = f"{record.index}:{model_id}:{run_index}"
            await self._recorder.record(
                event_type="agent_message",
                step_id=f"{step_base}:message",
                payload={"text": inference.text},
            )
            for tool_index, tool in enumerate(inference.tool_calls):
                await self._recorder.record(
                    event_type="tool_call",
                    step_id=f"{step_base}:tool:{tool_index}",
                    payload={
                        "tool_name": tool.tool_name,
                        "arguments": tool.arguments,
                    },
                )
                await self._recorder.record(
                    event_type="tool_result",
                    step_id=f"{step_base}:tool:{tool_index}:result",
                    payload={"tool_name": tool.tool_name, "success": True},
                )

            score = EvaluationEngine.score(
                record=record,
                actual_output=inference.text,
                actual_tools=inference.tool_calls,
                metrics=metrics,
                matching_mode=matching_mode,
            )

            result = RecordEvaluationResult(
                model_id=model_id,
                sample_index=record.index,
                run_index=run_index,
                input=record.input,
                expected_output=EvaluationEngine.serialize_expected_output(record),
                actual_output=inference.text,
                scores=score,
                latency_ms=inference.latency_ms,
                token_count=inference.token_count,
                cost=inference.cost,
                prompt_tokens=inference.prompt_tokens,
                completion_tokens=inference.completion_tokens,
            )
            if self._store is not None:
                prefix = f"{step_base}:"
                unit_events = [
                    event
                    for event in self._recorder.events
                    if (event.step_id or "").startswith(prefix)
                ]
                await self._store.commit_checkpoint(
                    self._run_id,
                    unit_key,
                    "succeeded",
                    _checkpoint_payload(result, unit_events),
                )
            return result, score

    def _note_unit_failure(self, message: str) -> tuple[None, None]:
        text = " ".join(message.split()).strip() or "unit failed"
        self._unit_errors.append(text[:500])
        return None, None

    async def _settled_units(self) -> dict[str, StoredCheckpoint]:
        if self._store is None:
            return {}
        rows = await self._store.list_checkpoints(self._run_id)
        return {row.unit_key: row for row in rows}
