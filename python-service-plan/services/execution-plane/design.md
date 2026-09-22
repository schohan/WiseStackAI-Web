# Service: execution-plane (Python / FastAPI)

> **Project:** This service lives in the **Python project** (`wisestackai-api`), separate from the web/Astro project (`wisestackai-web`). All wire formats with the web side are governed by the shared contracts in `contracts/` (mirror of the web repo's canonical contracts).

## Responsibility

Execute evaluations against agent configurations. This is the **only** code in the platform that talks to AI provider APIs and orchestrates sandboxes. Stateless and horizontally scalable — every run is dispatched as a single HTTP call from the web Control Plane and reported back via callbacks.

Implements §3 of the cross-project requirements doc (origin: `wisestackai-web/docs/scratch/eval-requirements.md`).

## Position in the architecture

```
Web Control Plane (TypeScript / Astro)        ◄── separate project
   │  POST /internal/eval/run  (EvalRunRequest)
   ▼
FastAPI app (this service)                    ◄── THIS PROJECT
   │
   ├── DatasetNormalizer.normalize(req.dataset)
   ├── EvaluationRuntime.run(req)
   │     │
   │     ├── for each (record × model_config):
   │     │     ├── if requires_sandbox → SandboxClient.spawn(...) → stream trace
   │     │     ├── else → InferenceClient.infer(record.input)
   │     │     ├── TraceRecorder.record(...)
   │     │     └── EvaluationEngine.score(actual, expected, mode)
   │     │
   │     └── ResultAggregator.aggregate(per_record_results)
   │
   ├── ControlPlaneClient.post_status(...)        ← throughout (HTTP to web)
   ├── ControlPlaneClient.post_trace_events(...)  ← throughout (HTTP to web)
   └── ControlPlaneClient.post_result(...)        ← on completion (HTTP to web)
```

## Technology

| Layer | Choice | Notes |
|-------|--------|-------|
| Web framework | FastAPI | Async, Pydantic-native |
| ASGI server | uvicorn | gunicorn-uvicorn workers in prod |
| Validation | Pydantic v2 | Models generated from JSON Schemas in `contracts/` |
| HTTP client | httpx (async) | For Control Plane callbacks + provider APIs |
| Sandbox client | docker SDK (Python) | Local; future: K8s client |
| Optional | DeepEval | Wrapped via adapter |
| Optional | TruLens, LangSmith | Wrapped via adapters |
| Concurrency | asyncio + bounded TaskGroup | Per-record parallelism with backpressure |
| Logging | `structlog` JSON output | All logs include `run_id` |

## Public API (HTTP)

| Method | Path | Purpose | Auth |
|--------|------|---------|------|
| POST | `/internal/eval/run` | Accept an `EvalRunRequest`. Returns `202 Accepted` immediately; work runs in background task. | `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}` |
| POST | `/internal/eval/cancel` | Best-effort cancel. Body: `{ run_id }`. | same |
| GET | `/internal/eval/status/{run_id}` | Last-known status of a running job (used by Control Plane's StatusMonitor). | same |
| GET | `/healthz` | Liveness. Returns `{ status: "ok", version, sandbox_ready }`. | none |
| GET | `/readyz` | Readiness. Returns `200` only when Docker socket reachable. | none |

The service **never** exposes user-facing routes. The web Control Plane is the only allowed caller of `/internal/*`.

**Model Trials (Phase C in this Python service):** Control Plane already persists `modelTrials` and talks to the **mock** Execution Plane at `POST /trials/run` (see `wisestackai-web/mocks/execution-plane`). FastAPI trial routes, OpenRouter chat inference, and Python contract models for `trial-run-*.schema.json` are **out of scope here until Phase C**. Leave the JSON Schemas in `contracts/` as the wire contract.

## File Layout (suggested, inside the Python project)

```
services/execution-plane/
├── design.md                         # this file
├── pyproject.toml                    # deps + ruff/black config
├── Dockerfile                        # multi-stage build; final stage is python:3.12-slim
├── uvicorn.conf.py                   # production server config
├── app/
│   ├── __init__.py
│   ├── main.py                       # FastAPI app factory + middleware + lifespan
│   ├── config.py                     # Settings (pydantic-settings) — env vars
│   ├── api/
│   │   ├── __init__.py
│   │   ├── eval.py                   # /internal/eval/* routes
│   │   └── health.py                 # /healthz, /readyz
│   ├── core/
│   │   ├── __init__.py
│   │   ├── schemas.py                # Pydantic models (GENERATED from contracts/)
│   │   ├── dataset_normalizer.py     # DatasetNormalizer
│   │   ├── evaluation_runtime.py     # EvaluationRuntime
│   │   ├── trace_recorder.py         # TraceRecorder
│   │   ├── evaluation_engine.py      # EvaluationEngine + matching strategies
│   │   ├── result_aggregator.py      # ResultAggregator
│   │   ├── inference_client.py       # InferenceClient (provider-agnostic)
│   │   └── job_registry.py           # In-memory registry of running asyncio tasks
│   ├── adapters/
│   │   ├── __init__.py
│   │   ├── base.py                   # BaseEvaluatorAdapter
│   │   ├── deepeval_adapter.py       # DeepEvalAdapter
│   │   ├── trulens_adapter.py        # TruLensAdapter
│   │   └── langsmith_adapter.py      # LangSmithAdapter
│   ├── sandbox/
│   │   ├── __init__.py
│   │   └── sandbox_client.py         # SandboxClient — wraps SandboxManager from sandbox-runtime
│   └── clients/
│       ├── __init__.py
│       └── control_plane_client.py   # ControlPlaneClient — async httpx wrapper
├── tests/
│   ├── conftest.py
│   ├── contracts/                    # cross-language JSON fixtures (shared with web side)
│   ├── test_dataset_normalizer.py
│   ├── test_evaluation_runtime.py
│   ├── test_evaluation_engine.py
│   ├── test_inference_client.py
│   ├── test_control_plane_client.py
│   └── test_api_eval.py
└── README.md
```

## Class Inventory

### `app.api.eval`

```python
@router.post("/internal/eval/run", status_code=202)
async def post_eval_run(req: EvalRunRequest, bg: BackgroundTasks) -> RunAccepted: ...

@router.post("/internal/eval/cancel")
async def post_eval_cancel(body: CancelRequest) -> CancelResult: ...

@router.get("/internal/eval/status/{run_id}")
async def get_eval_status(run_id: str) -> ExecutionStatusUpdate: ...
```

### `core.dataset_normalizer.DatasetNormalizer`

| Method | Purpose |
|--------|---------|
| `normalize(raw: dict) -> NormalizedDataset` | Validate input shape; coerce inputs/expected outputs into a canonical record list. Handles JSON, CSV-as-list-of-rows, and the existing GoldenDataset format from the web project. |
| `validate(records: list[Record]) -> list[ValidationIssue]` | Pre-flight quality checks; non-fatal warnings surfaced via status updates. |

### `core.evaluation_runtime.EvaluationRuntime`

The orchestrator. One instance per run.

| Method | Purpose |
|--------|---------|
| `__init__(self, req: EvalRunRequest, control_plane: ControlPlaneClient, sandbox: SandboxClient, recorder: TraceRecorder, engine: EvaluationEngine)` | DI; called by route handler. |
| `async run(self) -> EvaluationResult` | Main loop: normalize → schedule per-record tasks → aggregate → return. Posts status updates throughout. |
| `async _run_record(self, record, model_config) -> RecordResult` | Single (record × model) execution. Picks `_run_sandboxed` or `_run_in_process`. |
| `async _run_in_process(self, record, model_config) -> RecordResult` | For pure scoring tasks (no agent / tools). Uses `InferenceClient` directly. |
| `async _run_sandboxed(self, record, model_config) -> RecordResult` | For agent runs; spawns sandbox via `SandboxClient.spawn`. |
| `async cancel(self) -> None` | Sets cancel flag, cancels in-flight tasks, asks sandbox to teardown any running containers. |

### `core.trace_recorder.TraceRecorder`

| Method | Purpose |
|--------|---------|
| `__init__(self, run_id: str, control_plane: ControlPlaneClient, batch_size: int = 50, flush_interval_s: float = 1.0)` | Sets up a background flush task. |
| `async record(self, event: TraceEvent) -> None` | Buffers event. Flushes when batch full or interval elapsed. |
| `async flush(self) -> int` | Forces a flush of buffered events to the Control Plane via `ControlPlaneClient.post_trace_events`. Returns count flushed. |
| `async close(self) -> None` | Final flush, cancel background task. |

### `core.evaluation_engine.EvaluationEngine`

Implements the metric scoring spec'd in §3 of the requirements doc (`tool_accuracy`, `completion_rate`, `task_success_rate`).

| Method | Purpose |
|--------|---------|
| `score(actual: TraceEventList, expected: TraceEventList, mode: MatchingMode) -> RecordScore` | Pure function: compute per-record metrics for one matching mode. |
| `aggregate(per_record: list[RecordScore]) -> RunMetrics` | Pure aggregation across records. |
| `_match_ordered(...) / _match_flexible(...) / _match_dag(...)` | Three matching strategies; `dag` is a stub in MVP. |

### `core.result_aggregator.ResultAggregator`

| Method | Purpose |
|--------|---------|
| `build_evaluation_result(run_id, run_metrics, per_record, error_details, trace_id?) -> EvaluationResult` | Wraps everything into the canonical wire format defined in `contracts/evaluation-result.schema.json` (validated by zod on the web side). |
| `build_recommendations(per_model_summary, providers) -> RecommendationSet` | Three-tier recommendation generation (performance, budget, balanced). Mirrors the web project's existing TS implementation in `EvaluationService.generateEvaluationRecommendations`. |

### `core.inference_client.InferenceClient`

Provider-agnostic.

| Method | Purpose |
|--------|---------|
| `async infer(self, model_config, prompt: str, **kwargs) -> InferenceResponse` | Routes to provider-specific impl based on `model_config.provider`. Returns text + token counts + latency + cost estimate. |
| `_dispatch_openai`, `_dispatch_anthropic`, `_dispatch_bedrock`, `_dispatch_local` | Provider impls; lazy-imported to keep cold start small. |

### `adapters.base.BaseEvaluatorAdapter`

| Method | Purpose |
|--------|---------|
| `async evaluate(self, record, model_output) -> AdapterScore` | Adapter contract; impl per framework. |
| `name() -> str` | Adapter identifier for logs/audit. |

Concrete: `DeepEvalAdapter`, `TruLensAdapter`, `LangSmithAdapter`. All are optional — disabled if their library is not installed (`importlib.util.find_spec`).

### `sandbox.sandbox_client.SandboxClient`

| Method | Purpose |
|--------|---------|
| `async spawn(self, req: SandboxSpawnRequest) -> SandboxHandle` | Spawn a sandbox container; return a handle that exposes `stream_trace()` and `wait()`. |
| `async destroy(self, sandbox_id: str) -> None` | Tear down a running sandbox. |

### `clients.control_plane_client.ControlPlaneClient`

Talks to the **web project's** internal API:

| Method | Purpose | Endpoint |
|--------|---------|----------|
| `async post_status(self, run_id, status, progress?, message?) -> None` | Status callback. Retries with exponential backoff. | `POST {control_plane_callback_url}/evaluations/{run_id}/status` |
| `async post_trace_events(self, run_id, events: list[TraceEvent]) -> None` | Bulk POST trace events. | `POST {control_plane_callback_url}/evaluations/{run_id}/trace` |
| `async post_result(self, run_id, result: EvaluationResult) -> None` | Final POST. Idempotent. | `POST {control_plane_callback_url}/evaluations/{run_id}/result` |
| `async post_recommendation_set(self, run_id, recs: RecommendationSet) -> None` | Optional separate POST when computed. | (TBD with web team) |

`control_plane_callback_url` is read from `Settings.control_plane_callback_url` (e.g. `https://app.wisestackai.com/api/internal`).

### `core.job_registry.JobRegistry`

| Method | Purpose |
|--------|---------|
| `register(run_id, task: asyncio.Task) -> None` | Track in-flight runs for cancel + status endpoints. |
| `get_status(run_id) -> ExecutionStatusUpdate \| None` | For `GET /internal/eval/status/{run_id}`. |
| `cancel(run_id) -> bool` | Cancels the asyncio.Task; returns True if cancelled. |

## Configuration (`app/config.py`)

```python
class Settings(BaseSettings):
    internal_service_token: str
    control_plane_callback_url: str        # e.g. https://app/api/internal
    sandbox_image_tag: str = "wisestack/sandbox:latest"
    sandbox_network: str = "none"
    sandbox_default_memory_mb: int = 512
    sandbox_default_cpu_limit: float = 1.0
    sandbox_default_timeout_seconds: int = 300
    max_concurrent_records_per_run: int = 8
    trace_flush_interval_s: float = 1.0
    trace_batch_size: int = 50
    log_level: str = "INFO"
```

Loaded from env (`EXEC_<UPPER>` prefix) and `.env`.

## Invariants

- This service **never** writes to MongoDB. All persistence happens via the web Control Plane callback.
- This service is **stateless across processes**; in-memory `JobRegistry` is per-process and rebuilt on restart. Lost in-flight runs are reconciled by the web Control Plane's `StatusMonitor`.
- All inbound calls validated by the generated Pydantic models from `contracts/`.
- All outbound HTTP calls include `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}`.
- Bounded concurrency per run via `asyncio.Semaphore(max_concurrent_records_per_run)` to prevent provider rate-limit storms.
- Cancellation is cooperative and idempotent.

## Test Coverage Goals

- `DatasetNormalizer` accepts JSON, CSV-row-list, and `GoldenDataset` shapes; rejects malformed.
- `EvaluationEngine.score`: ordered / flexible matching against synthetic traces; `task_success_rate` is 1.0 only when every required tool fires.
- `EvaluationRuntime.run` posts `running` then `completed` status updates in order.
- `ControlPlaneClient`: retries on 5xx; gives up after N attempts; never retries on 4xx.
- `JobRegistry.cancel` aborts in-flight `asyncio.Task` and tells `SandboxClient` to destroy.
- `/internal/eval/run` returns 202 immediately and the Pydantic model rejects bad payloads with 422.
- Cross-language fixture compatibility: `tests/contracts/` accepts the same JSON fixtures the web project uses (sourced from `wisestackai-web/.../__tests__/fixtures/`).

## Deployment Notes

- Production: gunicorn + N uvicorn workers per CPU.
- Health probes: K8s liveness `/healthz`, readiness `/readyz`.
- Horizontal scale freely; runs are independent.
- Sandbox spawning requires Docker socket access (or K8s API access) — restricted via Pod Security Policy / SELinux profile in prod.
