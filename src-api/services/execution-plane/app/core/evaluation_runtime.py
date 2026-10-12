"""Evaluation runtime orchestrator — Phase 1 in-process execution with mock inference."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime
from typing import Literal

import structlog

from app.core.dataset_normalizer import DatasetNormalizer, NormalizedRecord
from app.core.evaluation_engine import EvaluationEngine, RecordScore
from app.core.inference_client import MockInferenceClient
from app.core.job_registry import JobRegistry
from app.core.result_aggregator import RecordEvaluationResult, ResultAggregator
from app.core.schemas import EvalSubmitPayload, ModelMeta, StoredJobResults
from app.core.trace_recorder import TraceRecorder

logger = structlog.get_logger()
MatchingMode = Literal["ordered", "flexible", "dag"]


class EvaluationRuntime:
    def __init__(
        self,
        *,
        payload: EvalSubmitPayload,
        registry: JobRegistry,
        abort_event: asyncio.Event,
        max_concurrent_records: int = 8,
    ) -> None:
        self._payload = payload
        self._registry = registry
        self._abort_event = abort_event
        self._run_id = payload.run_id
        self._semaphore = asyncio.Semaphore(max_concurrent_records)
        self._recorder = TraceRecorder(payload.run_id)
        self._inference = MockInferenceClient(run_id=payload.run_id)
        self._cancelled = False

    async def run(self) -> StoredJobResults | None:
        run_id = self._run_id
        normalized = DatasetNormalizer.normalize(self._payload.dataset)
        issues = DatasetNormalizer.validate(normalized.records)

        if not normalized.records:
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
        completed_units = 0
        per_record_scores: list[RecordScore] = []
        record_results: list[RecordEvaluationResult] = []

        self._registry.set_status(
            run_id,
            "running",
            progress=0.0,
            message=f"evaluating 0/{total_units} units",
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
                    result = await task
                    if result is None:
                        continue
                    record_result, score = result
                    record_results.append(record_result)
                    per_record_scores.append(score)
                    completed_units += 1
                    progress = min(0.99, completed_units / total_units)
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

            run_metrics = EvaluationEngine.aggregate(per_record_scores, metrics)
            stored = ResultAggregator.build_job_results(
                per_record=record_results,
                model_ids=model_ids,
                metrics=metrics,
                run_metrics=run_metrics,
            )
            self._registry.set_trace_events(run_id, self._recorder.events)
            self._registry.set_status(
                run_id,
                "completed",
                progress=1.0,
                message="evaluation finished",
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
            logger.error("evaluation runtime failed", run_id=run_id, err=str(err))
            self._registry.set_status(
                run_id,
                "failed",
                message="evaluation failed",
                completed_at=datetime.now(UTC),
                error_message=str(err),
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
    ) -> tuple[RecordEvaluationResult, RecordScore] | None:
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

            inference = await self._inference.infer(
                record=record,
                model=meta,
                run_index=run_index,
            )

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

            return (
                RecordEvaluationResult(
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
                ),
                score,
            )
