"""Benchmark runtime orchestrator.

Mock inference is the default. Live mode uses ProviderInferenceClient. Completed units
are checkpointed so a restarted worker skips them.
"""

from __future__ import annotations

import asyncio
import json
import re
import time
from datetime import UTC, datetime
from typing import Any, Literal, Protocol

import structlog

from app.contracts.schemas import EvalSubmitPayload, ModelMeta, StoredJobResults
from app.jobs.benchmarks.benchmark_engine import BenchmarkEngine, RecordScore
from app.jobs.benchmarks.case_files import CaseFileCache, FileFetch, attach_parts, files_of
from app.jobs.benchmarks.citations import number_chunks
from app.jobs.benchmarks.dataset_normalizer import (
    DatasetNormalizer,
    NormalizedRecord,
    criteria_list,
    retrieved_context_texts,
    user_query_text,
)
from app.jobs.benchmarks.field_scoring import parse_field_schema
from app.jobs.benchmarks.job_registry import JobRegistry
from app.jobs.benchmarks.judge_metrics import (
    JUDGE_METRIC_IDS,
    InferenceJudge,
    passages_for,
    score_judge_metrics,
)
from app.jobs.benchmarks.prompt_render import (
    PromptTemplate,
    parse_prompt_template,
    render_for_record,
)
from app.jobs.benchmarks.result_aggregator import RecordBenchmarkResult, ResultAggregator
from app.jobs.benchmarks.retrieval_scoring import (
    first_hit_rank,
    rank_corpus,
    ranked_ids_from_output,
)
from app.jobs.benchmarks.trace_recorder import TraceEvent, TraceRecorder
from app.jobs.job_store import JobStore, StoredCheckpoint
from app.providers.inference_client import (
    InferenceError,
    InferenceResponse,
    RuntimeMessage,
    RuntimeTool,
    validate_structured_output,
)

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


class AgentInferenceClient(InferenceClient, Protocol):
    async def infer_turn(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
        messages: list[RuntimeMessage],
        tools: list[RuntimeTool],
    ) -> InferenceResponse: ...


class UnavailableInferenceClient:
    """Fail closed when a runtime is constructed without an explicit adapter."""

    async def infer(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
    ) -> InferenceResponse:
        del record, model, run_index
        raise InferenceError("inference adapter is not configured", permanent=True)


def eval_unit_key(sample_index: int, model_id: str, run_index: int) -> str:
    return f"{sample_index}:{model_id}:{run_index}"


def _result_from_checkpoint(
    payload: dict[str, Any],
) -> tuple[RecordBenchmarkResult, RecordScore, list[TraceEvent]]:
    raw = payload.get("result")
    if not isinstance(raw, dict):
        raise TypeError("checkpoint result missing")
    scores = raw.get("scores")
    score_map = scores if isinstance(scores, dict) else {}
    result = RecordBenchmarkResult(
        model_id=str(raw["model_id"]),
        sample_index=int(raw["sample_index"]),
        run_index=int(raw["run_index"]),
        input=str(raw.get("input") or ""),
        expected_output=str(raw.get("expected_output") or ""),
        actual_output=str(raw.get("actual_output") or ""),
        scores=RecordScore(
            scores={str(k): float(v) for k, v in score_map.items()},
            matched_tools=0,
            expected_tools=0,
        ),
        latency_ms=int(raw.get("latency_ms") or 0),
        token_count=int(raw.get("token_count") or 0),
        cost=float(raw.get("cost") or 0),
        prompt_tokens=raw.get("prompt_tokens"),
        completion_tokens=raw.get("completion_tokens"),
        provider_cost_usd=(
            float(raw["provider_cost_usd"])
            if isinstance(raw.get("provider_cost_usd"), (int, float))
            else None
        ),
        generation_id=(
            raw.get("generation_id") if isinstance(raw.get("generation_id"), str) else None
        ),
        served_model=raw.get("served_model") if isinstance(raw.get("served_model"), str) else None,
        provider=raw.get("provider") if isinstance(raw.get("provider"), str) else None,
        evaluator_evidence=(
            raw.get("evaluator_evidence")
            if isinstance(raw.get("evaluator_evidence"), dict)
            else None
        ),
        judge_tokens=(
            int(raw["judge_tokens"]) if isinstance(raw.get("judge_tokens"), (int, float)) else None
        ),
    )
    events = [TraceEvent.model_validate(event) for event in payload.get("trace") or []]
    return result, result.scores, events


def _checkpoint_payload(
    result: RecordBenchmarkResult,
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
            "provider_cost_usd": result.provider_cost_usd,
            "generation_id": result.generation_id,
            "served_model": result.served_model,
            "provider": result.provider,
            "evaluator_evidence": result.evaluator_evidence,
            "judge_tokens": result.judge_tokens,
        },
        "trace": [event.model_dump(mode="json") for event in events],
    }


def _runtime_messages(
    record: NormalizedRecord, template: PromptTemplate | None = None
) -> list[RuntimeMessage]:
    """Messages for one case. A workspace prompt template, when pinned, shapes them.

    With slots, the rendered template is the whole user message (it carries any context it names).
    Without slots, the template is the system message, followed by the case's own context and messages.
    """
    if template is not None and template.slots:
        return [RuntimeMessage(role="user", content=render_for_record(template, record))]
    messages = _case_messages(record)
    if template is None:
        return messages
    case_system = "\n\n".join(message.content for message in messages if message.role == "system")
    system = template.body if not case_system else f"{template.body}\n\n{case_system}"
    return [RuntimeMessage(role="system", content=system)] + [
        message for message in messages if message.role != "system"
    ]


def _case_messages(record: NormalizedRecord) -> list[RuntimeMessage]:
    retrieved = retrieved_context_texts(record) if record.kind == "rag" else []
    if retrieved:
        return [
            RuntimeMessage(role="system", content=number_chunks(retrieved)),
            RuntimeMessage(role="user", content=user_query_text(record)),
        ]

    messages: list[RuntimeMessage] = []
    if record.context:
        # Q&A chunks are numbered so answers can cite them; other context stays as written.
        content = (
            number_chunks(record.context) if record.kind == "rag" else "\n".join(record.context)
        )
        messages.append(RuntimeMessage(role="system", content=content))
    raw = record.raw_input
    if isinstance(raw, list) and all(isinstance(item, dict) for item in raw):
        for item in raw:
            role = item.get("role")
            content = item.get("content")
            if role in {"system", "user", "assistant"} and isinstance(content, str):
                messages.append(RuntimeMessage(role=role, content=content))
    if not messages or not any(message.role == "user" for message in messages):
        messages.append(RuntimeMessage(role="user", content=record.input))
    return messages


def _runtime_tools(record: NormalizedRecord) -> list[RuntimeTool]:
    raw_tools = record.environment.get("tools")
    tools: list[RuntimeTool] = []
    if isinstance(raw_tools, list):
        for item in raw_tools:
            if not isinstance(item, dict) or not isinstance(item.get("name"), str):
                continue
            parameters = item.get("parameters")
            tools.append(
                RuntimeTool(
                    name=item["name"],
                    description=(
                        item.get("description") if isinstance(item.get("description"), str) else ""
                    ),
                    parameters=parameters if isinstance(parameters, dict) else {"type": "object"},
                )
            )
    if not tools:
        tools = [
            RuntimeTool(name=tool.tool_name, parameters={"type": "object"})
            for tool in record.expected_tools
        ]
    return tools


def _fixture_tool_result(
    record: NormalizedRecord, tool_name: str, arguments: dict[str, Any]
) -> Any:
    fixtures = record.environment.get("tool_fixtures")
    if isinstance(fixtures, dict) and tool_name in fixtures:
        return fixtures[tool_name]
    return {"ok": True, "tool_name": tool_name, "arguments": arguments}


class BenchmarkRuntime:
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
        max_agent_steps: int = 8,
        file_fetch: FileFetch | None = None,
    ) -> None:
        self._payload = payload
        self._case_files = CaseFileCache(file_fetch)
        self._field_schema = parse_field_schema(
            payload.dataset.get("field_schema") if isinstance(payload.dataset, dict) else None
        )
        self._criteria = criteria_list(
            payload.dataset.get("criteria") if isinstance(payload.dataset, dict) else None
        )
        self._prompt_template = parse_prompt_template(
            getattr(payload.eval_config, "prompt", None) if payload.eval_config else None
        )
        self._registry = registry
        self._abort_event = abort_event
        self._run_id = payload.run_id
        self._semaphore = asyncio.Semaphore(max_concurrent_records)
        self._recorder = TraceRecorder(payload.run_id)
        self._inference = inference or UnavailableInferenceClient()
        self._store = store
        self._max_attempts = max(1, max_attempts)
        self._max_agent_steps = max(1, max_agent_steps)
        self._cancelled = False
        self._prior_events: list[TraceEvent] = []
        self._unit_errors: list[str] = []
        self._judge_config: dict[str, Any] | None = None
        self._shared_passages = True
        # Retrieval: each corpus text is embedded once per model, then reused by every case.
        self._corpus_vectors: dict[tuple[str, str], list[float]] = {}
        self._corpus_locks: dict[str, asyncio.Lock] = {}

    async def run(self) -> StoredJobResults | None:
        run_id = self._run_id
        normalized = DatasetNormalizer.normalize(self._payload.dataset)
        issues = DatasetNormalizer.validate(normalized.records)

        if not normalized.records:
            logger.error("benchmark failed", run_id=run_id, error_message="empty_dataset")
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
            else list(BenchmarkEngine.STANDARD_METRICS)
        )
        try:
            BenchmarkEngine.validate_metrics(metrics, normalized.records)
        except ValueError as err:
            detail = str(err)[:1000]
            logger.error("benchmark metric validation failed", run_id=run_id, error_message=detail)
            self._registry.set_status(
                run_id,
                "failed",
                progress=1.0,
                message="benchmark metric validation failed",
                completed_at=datetime.now(UTC),
                error_message=detail,
            )
            return None
        judge_config = self._payload.eval_config.judge if self._payload.eval_config else None
        needs_judge = any(metric in JUDGE_METRIC_IDS for metric in metrics)
        if needs_judge:
            raw_model_id = judge_config.get("model_id") if isinstance(judge_config, dict) else None
            if not isinstance(raw_model_id, str) or not raw_model_id.strip():
                self._registry.set_status(
                    run_id,
                    "failed",
                    progress=1.0,
                    message="benchmark metric validation failed",
                    completed_at=datetime.now(UTC),
                    error_message="judge model is required for llm_judge metrics",
                )
                return None
            if not callable(getattr(self._inference, "complete", None)):
                self._registry.set_status(
                    run_id,
                    "failed",
                    progress=1.0,
                    message="benchmark metric validation failed",
                    completed_at=datetime.now(UTC),
                    error_message="judge client cannot complete a prompt",
                )
                return None
        self._judge_config = judge_config if isinstance(judge_config, dict) else None
        self._shared_passages = len({passages_for(record) for record in normalized.records}) <= 1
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
        record_results: list[RecordBenchmarkResult] = []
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
        logger.info(
            "benchmark running",
            run_id=run_id,
            samples=len(normalized.records),
            models=len(model_ids),
            units=total_units,
            resumed_units=len(settled),
            matching_mode=matching_mode,
        )
        if normalized.warnings:
            logger.warning(
                "dataset normalization warnings", run_id=run_id, warnings=normalized.warnings
            )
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
                        shared_passages=self._shared_passages,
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
                logger.info(
                    "benchmark cancelled",
                    run_id=run_id,
                    completed_units=completed_units,
                    units=total_units,
                )
                self._registry.set_status(
                    run_id,
                    "cancelled",
                    progress=round(completed_units / total_units, 4) if total_units else 0.0,
                    message="benchmark cancelled",
                    completed_at=datetime.now(UTC),
                )
                return None

            if completed_units == 0:
                detail = status_error_message(self._unit_errors)
                logger.error(
                    "benchmark units failed",
                    run_id=run_id,
                    failed_units=failed_units,
                    error_message=detail,
                )
                self._registry.set_status(
                    run_id,
                    "failed",
                    progress=1.0,
                    message="benchmark failed",
                    completed_at=datetime.now(UTC),
                    error_message=detail,
                )
                return None

            run_metrics = BenchmarkEngine.aggregate(per_record_scores, metrics)
            judge_model_id = None
            raw_judge_id = (
                self._judge_config.get("model_id") if isinstance(self._judge_config, dict) else None
            )
            if isinstance(raw_judge_id, str):
                judge_model_id = raw_judge_id
            stored = ResultAggregator.build_job_results(
                per_record=record_results,
                model_ids=model_ids,
                metrics=metrics,
                run_metrics=run_metrics,
                judge_model_id=judge_model_id,
                planned_per_model=len(normalized.records) * runs_per_sample,
            )
            self._registry.set_trace_events(run_id, self._prior_events + self._recorder.events)
            message = "benchmark finished"
            if failed_units:
                message = f"benchmark finished with {failed_units} failed units"
            self._registry.set_status(
                run_id,
                "completed",
                progress=1.0,
                message=message,
                completed_at=datetime.now(UTC),
                results=stored,
            )
            logger.info(
                "benchmark complete",
                run_id=run_id,
                units=total_units,
                trace_events=len(self._recorder.events),
            )
            return stored
        except asyncio.CancelledError:
            logger.info("benchmark cancelled", run_id=run_id, completed_units=completed_units)
            self._registry.set_status(
                run_id,
                "cancelled",
                message="benchmark cancelled",
                completed_at=datetime.now(UTC),
            )
            raise
        except Exception as err:  # noqa: BLE001
            detail = str(err)[:1000]
            logger.error("benchmark runtime failed", run_id=run_id, err=detail)
            self._registry.set_status(
                run_id,
                "failed",
                message="benchmark failed",
                completed_at=datetime.now(UTC),
                error_message=detail or "benchmark_failed",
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
        shared_passages: bool = True,
    ) -> tuple[RecordBenchmarkResult, RecordScore] | tuple[None, None] | None:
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
            inference = None
            for _ in range(self._max_attempts):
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
                    attempt = max(attempt + 1, checkpoint.attempt_count)
                    if attempt > self._max_attempts:
                        await self._store.commit_checkpoint(
                            self._run_id,
                            unit_key,
                            "failed_permanent",
                            {"error": "attempt_budget_exceeded"},
                        )
                        return self._note_unit_failure("attempt_budget_exceeded")
                else:
                    attempt += 1
                try:
                    inference = await self._execute_inference(
                        record=record, model=meta, run_index=run_index, step_base=unit_key
                    )
                    score, evidence, judge_tokens = await self._score_unit(
                        record=record,
                        actual_output=inference.text,
                        actual_tools=inference.tool_calls,
                        metrics=metrics,
                        matching_mode=matching_mode,
                        shared_passages=shared_passages,
                    )
                    break
                except InferenceError as err:
                    await self._recorder.record(
                        event_type="retry",
                        step_id=f"{unit_key}:retry:{attempt}",
                        payload={
                            "attempt": attempt,
                            "permanent": err.permanent,
                            "error": str(err)[:300],
                        },
                    )
                    if err.permanent or attempt >= self._max_attempts:
                        if self._store is not None:
                            await self._store.commit_checkpoint(
                                self._run_id,
                                unit_key,
                                "failed_permanent",
                                {"error": str(err)},
                            )
                        return self._note_unit_failure(str(err))
                    continue
            if inference is None:
                return self._note_unit_failure("attempt_budget_exceeded")

            await self._recorder.record(
                event_type="agent_message",
                step_id=f"{unit_key}:message",
                payload={"text": inference.text},
            )

            result = RecordBenchmarkResult(
                model_id=model_id,
                sample_index=record.index,
                run_index=run_index,
                input=record.input,
                expected_output=BenchmarkEngine.serialize_expected_output(record),
                actual_output=inference.text,
                scores=score,
                latency_ms=inference.latency_ms,
                token_count=inference.token_count,
                cost=inference.cost,
                prompt_tokens=inference.prompt_tokens,
                completion_tokens=inference.completion_tokens,
                provider_cost_usd=inference.cost if inference.cost_from_provider else None,
                generation_id=inference.generation_id,
                served_model=inference.served_model,
                provider=inference.provider,
                evaluator_evidence=evidence,
                judge_tokens=judge_tokens,
            )
            if self._store is not None:
                prefix = f"{unit_key}:"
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

    async def _score_unit(
        self,
        *,
        record: NormalizedRecord,
        actual_output: str,
        actual_tools: list,
        metrics: list[str],
        matching_mode: MatchingMode,
        shared_passages: bool,
    ) -> tuple[RecordScore, dict[str, Any] | None, int | None]:
        score = BenchmarkEngine.score(
            record=record,
            actual_output=actual_output,
            actual_tools=actual_tools,
            metrics=metrics,
            matching_mode=matching_mode,
            field_schema=self._field_schema,
        )
        if record.kind == "retrieval":
            ranked = ranked_ids_from_output(actual_output)
            return (
                score,
                {
                    "ranked_ids": ranked,
                    "relevant_ids": list(record.relevant_ids),
                    "first_relevant_rank": first_hit_rank(record.relevant_ids, ranked),
                },
                None,
            )
        if not self._judge_config or not any(metric in JUDGE_METRIC_IDS for metric in metrics):
            return score, None, None
        caller = InferenceJudge(self._inference, self._judge_config)
        try:
            judge_scores, evidence, judge_tokens = await score_judge_metrics(
                record=record,
                actual_output=actual_output,
                metrics=metrics,
                caller=caller,
                shared_passages=shared_passages,
                template_id=caller.template_id,
                criteria=self._criteria,
            )
        except (ValueError, TypeError) as err:
            raise InferenceError(str(err), permanent=False) from err
        scored = RecordScore(
            scores={**score.scores, **judge_scores},
            matched_tools=score.matched_tools,
            expected_tools=score.expected_tools,
        )
        return scored, evidence, judge_tokens

    async def _execute_inference(
        self,
        *,
        record: NormalizedRecord,
        model: ModelMeta,
        run_index: int,
        step_base: str,
    ) -> InferenceResponse:
        """Run typed turns, deterministic fixtures, and bounded tool execution."""
        if record.kind == "retrieval":
            return await self._retrieve(record=record, model=model)
        infer_turn = getattr(self._inference, "infer_turn", None)
        if not callable(infer_turn):
            # Only test doubles and the unavailable client land here. Both real clients take messages,
            # which is where the pinned prompt template is applied.
            return await self._inference.infer(record=record, model=model, run_index=run_index)
        messages = _runtime_messages(record, self._prompt_template)
        if record.files:
            messages = attach_parts(messages, await self._case_files.parts_for(files_of(record)))
        tools = _runtime_tools(record)
        allowed_tools = {tool.name for tool in tools}
        config = self._payload.eval_config
        raw_budget = config.budget if config else None
        raw_budget = raw_budget if isinstance(raw_budget, dict) else {}
        max_steps = (
            config.max_agent_steps if config and config.max_agent_steps else self._max_agent_steps
        )
        max_tokens = (
            config.max_tokens
            if config and config.max_tokens
            else raw_budget.get("max_tokens", raw_budget.get("maxTokens"))
        )
        max_cost = (
            config.max_cost_usd
            if config and config.max_cost_usd
            else raw_budget.get("max_cost_usd", raw_budget.get("maxCostUsd"))
        )
        max_tokens = max_tokens if isinstance(max_tokens, int) and max_tokens > 0 else None
        max_cost = float(max_cost) if isinstance(max_cost, (int, float)) and max_cost > 0 else None
        actual_tools = []
        total_tokens = 0
        total_cost = 0.0
        await self._recorder.record(
            event_type="state_update",
            step_id=f"{step_base}:state:started",
            payload={"state": "agent_started", "max_steps": max_steps},
        )
        for step in range(max_steps):
            await self._recorder.record(
                event_type="inference_request",
                step_id=f"{step_base}:request:{step}",
                payload={"step": step, "message_count": len(messages), "tool_count": len(tools)},
            )
            response = await infer_turn(
                record=record,
                model=model,
                run_index=run_index,
                messages=messages,
                tools=tools,
            )
            total_tokens += response.token_count
            total_cost += response.cost
            if max_tokens is not None and total_tokens > max_tokens:
                raise InferenceError("agent token budget exceeded", permanent=True)
            if max_cost is not None and total_cost > max_cost:
                raise InferenceError("agent cost budget exceeded", permanent=True)
            await self._recorder.record(
                event_type="inference_response",
                step_id=f"{step_base}:response:{step}",
                parent_step_id=f"{step_base}:request:{step}",
                payload={
                    "step": step,
                    "tool_call_count": len(response.tool_calls),
                    "is_final": response.is_final,
                    "token_count": response.token_count,
                },
            )
            if response.tool_calls:
                provider_calls = [
                    {
                        "id": (
                            response.tool_call_ids[index]
                            if index < len(response.tool_call_ids) and response.tool_call_ids[index]
                            else f"{step_base}:tool:{step}:{index}"
                        ),
                        "type": "function",
                        "function": {
                            "name": tool_call.tool_name,
                            "arguments": json.dumps(
                                tool_call.arguments, separators=(",", ":"), sort_keys=True
                            ),
                        },
                    }
                    for index, tool_call in enumerate(response.tool_calls)
                ]
                messages.append(
                    RuntimeMessage(
                        role="assistant", content=response.text, tool_calls=provider_calls
                    )
                )
                for tool_index, tool_call in enumerate(response.tool_calls):
                    if tool_call.tool_name not in allowed_tools:
                        raise InferenceError(
                            f"model requested unavailable tool: {tool_call.tool_name}",
                            permanent=True,
                        )
                    call_id = str(provider_calls[tool_index]["id"])
                    actual_tools.append(tool_call)
                    await self._recorder.record(
                        event_type="tool_call",
                        step_id=call_id,
                        parent_step_id=f"{step_base}:request:{step}",
                        payload={
                            "tool_name": tool_call.tool_name,
                            "arguments": tool_call.arguments,
                        },
                    )
                    result = _fixture_tool_result(record, tool_call.tool_name, tool_call.arguments)
                    messages.append(
                        RuntimeMessage(
                            role="tool",
                            content=json.dumps(result, separators=(",", ":"), sort_keys=True),
                            tool_call_id=call_id,
                        )
                    )
                    await self._recorder.record(
                        event_type="tool_result",
                        step_id=f"{call_id}:result",
                        parent_step_id=call_id,
                        payload={"tool_name": tool_call.tool_name, "success": True},
                    )
                continue
            if not response.is_final:
                raise InferenceError("agent response ended without a final answer", permanent=True)
            schema = record.raw_expected.get("schema")
            if record.kind == "structured_output" and isinstance(schema, dict):
                validate_structured_output(response.text, schema)
            await self._recorder.record(
                event_type="state_update",
                step_id=f"{step_base}:state:completed",
                payload={"state": "agent_completed", "steps": step + 1},
            )
            return InferenceResponse(
                text=response.text,
                tool_calls=actual_tools,
                latency_ms=response.latency_ms,
                token_count=total_tokens,
                cost=total_cost,
                prompt_tokens=response.prompt_tokens,
                completion_tokens=response.completion_tokens,
                cost_from_provider=response.cost_from_provider,
            )
        raise InferenceError("agent step budget exceeded", permanent=True)

    async def _retrieve(self, *, record: NormalizedRecord, model: ModelMeta) -> InferenceResponse:
        """Embed the query (and any corpus text this model hasn't seen), rank the corpus, return the ids."""
        embed = getattr(self._inference, "embed", None)
        if not callable(embed):
            raise InferenceError("this inference client can't embed text", permanent=True)
        query = record.raw_input["query"] if isinstance(record.raw_input, dict) else record.input
        started = time.perf_counter()
        tokens, cost, from_provider = 0, 0.0, False
        lock = self._corpus_locks.setdefault(model.model_id, asyncio.Lock())
        async with lock:
            missing = list(
                dict.fromkeys(
                    text
                    for _, text in record.corpus
                    if (model.model_id, text) not in self._corpus_vectors
                )
            )
            if missing:
                corpus = await embed(model=model, texts=missing)
                for text, vector in zip(missing, corpus.vectors):
                    self._corpus_vectors[(model.model_id, text)] = vector
                tokens, cost, from_provider = (
                    corpus.token_count,
                    corpus.cost,
                    corpus.cost_from_provider,
                )
        response = await embed(model=model, texts=[query])
        documents = [
            (doc_id, self._corpus_vectors[(model.model_id, text)]) for doc_id, text in record.corpus
        ]
        ranked = rank_corpus(response.vectors[0], documents)
        tokens += response.token_count
        return InferenceResponse(
            text=json.dumps(ranked),
            tool_calls=[],
            latency_ms=round((time.perf_counter() - started) * 1000),
            token_count=tokens,
            cost=round(cost + response.cost, 6),
            prompt_tokens=tokens,
            completion_tokens=0,
            cost_from_provider=from_provider or response.cost_from_provider,
        )

    def _note_unit_failure(self, message: str) -> tuple[None, None]:
        text = " ".join(message.split()).strip() or "unit failed"
        self._unit_errors.append(text[:500])
        return None, None

    async def _settled_units(self) -> dict[str, StoredCheckpoint]:
        if self._store is None:
            return {}
        rows = await self._store.list_checkpoints(self._run_id)
        return {row.unit_key: row for row in rows}
