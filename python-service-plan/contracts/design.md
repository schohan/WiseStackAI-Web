# Cross-Service Contracts — Python Bindings (MIRROR)

> **⚠️ SHARED CONTRACTS — MIRROR OF THE WEB REPO**
>
> The JSON Schemas in this folder are the **same content** as `wisestackai-web/contracts/*.schema.json`. This file documents the **Python-side perspective**: how each schema maps to a Pydantic model under `services/execution-plane/app/core/schemas.py` and where it is consumed inside the Python service.
>
> The web repo's equivalent file (`src/lib/modules/cross-service-contracts/design.md`) describes the same contracts from the TypeScript / zod perspective.

## Generation

`app/core/schemas.py` is **generated** from `contracts/*.schema.json` via `datamodel-code-generator`. Do not edit it by hand. Regenerate when schemas change:

```bash
datamodel-code-generator \
    --input contracts/ \
    --input-file-type jsonschema \
    --output services/execution-plane/app/core/schemas.py \
    --output-model-type pydantic_v2.BaseModel \
    --use-schema-description \
    --use-field-description \
    --target-python-version 3.12
```

CI verifies the committed `schemas.py` matches what regeneration would produce; drift fails the build.

## File Layout (Python perspective)

```
contracts/                                   ← mirror of web repo
├── README.md                                 # sync workflow
├── design.md                                 # this file
├── .checksums.txt                            # sha256 manifest, committed
├── eval-run-request.schema.json
├── execution-status-update.schema.json
├── trace-event.schema.json
├── tool-call-payload.schema.json
├── tool-result-payload.schema.json
├── evaluation-result.schema.json
└── sandbox-spawn-request.schema.json

services/execution-plane/app/core/schemas.py   ← generated Pydantic models
services/execution-plane/tests/contracts/      ← cross-language JSON fixtures
└── fixtures/
    ├── eval-run-request/
    ├── execution-status-update/
    ├── trace-event/
    └── ...
```

## Schema Inventory & Pydantic Bindings

### 1. `eval-run-request.schema.json`

**Direction:** Web Control Plane → Python Execution Plane.
**Pydantic model:** `EvalRunRequest`
**Used in:** `app/api/eval.post_eval_run`, `app/core/evaluation_runtime.EvaluationRuntime.__init__`.

```python
class EvalRunRequest(BaseModel):
    run_id: UUID4
    dataset: NormalizedDataset                       # nested model; see schema
    agent_config: AgentConfig                        # organization_id, model_id, provider_id, inference_settings
    eval_config: EvalConfig | None = None            # matching_mode, timeout_seconds, max_retries, metrics
```

The route handler validates the body via `EvalRunRequest`; bad payloads automatically return HTTP 422.

### 2. `execution-status-update.schema.json`

**Direction:** Python Execution Plane → Web Control Plane.
**Pydantic model:** `ExecutionStatusUpdate`
**Produced by:** `app/clients/control_plane_client.ControlPlaneClient.post_status`.
**Status transitions are monotonic** — the web side will reject out-of-order updates with 409.

```python
class ExecutionStatusUpdate(BaseModel):
    run_id: UUID4
    status: Literal["queued", "running", "completed", "failed", "cancelled"]
    progress: float | None = Field(default=None, ge=0.0, le=1.0)
    message: str | None = None
    timestamp: datetime
```

### 3. `trace-event.schema.json`

**Direction:** Sandbox Runtime → Execution Plane → Web Control Plane (forwarded).
**Pydantic model:** `TraceEvent` (discriminated by `event_type`).
**Produced by:** `sandbox-image/harness/trace_streamer.TraceStreamer`.
**Consumed by:** `app/core/trace_recorder.TraceRecorder.record`.

```python
EventType = Literal["tool_call", "tool_result", "agent_message", "error", "state_update"]

class TraceEvent(BaseModel):
    run_id: UUID4
    event_type: EventType
    timestamp: datetime
    payload: dict[str, Any]
    step_id: str | None = None
    parent_step_id: str | None = None
```

The `payload` field is intentionally permissive at the schema level; the more specific shapes for `tool_call` / `tool_result` are defined in #4 and #5 below.

### 4. `tool-call-payload.schema.json`

**Embedded in:** `TraceEvent.payload` when `event_type == "tool_call"`.
**Pydantic model:** `ToolCallPayload`.
**Produced by:** `harness.trace_streamer.TraceStreamer.tool_call`.

```python
class ToolCallPayload(BaseModel):
    tool_name: str
    arguments: dict[str, Any]
    call_id: str
```

### 5. `tool-result-payload.schema.json`

**Embedded in:** `TraceEvent.payload` when `event_type == "tool_result"`.
**Pydantic model:** `ToolResultPayload`.
**Produced by:** `harness.trace_streamer.TraceStreamer.tool_result`.

```python
class ToolResultPayload(BaseModel):
    tool_name: str
    result: dict[str, Any]
    success: bool | None = None
    duration_ms: float | None = None
    call_id: str
```

`call_id` must match a prior `ToolCallPayload.call_id` for the diff viewer / engine to pair them.

### 6. `evaluation-result.schema.json`

**Direction:** Python Execution Plane → Web Control Plane (single final POST per run).
**Pydantic model:** `EvaluationResult`.
**Produced by:** `app/core/result_aggregator.ResultAggregator.build_evaluation_result`.

```python
class RunMetrics(BaseModel):
    tool_accuracy: float | None = None
    completion_rate: float | None = None
    task_success_rate: float | None = None
    # plus any custom scenario metrics
    model_config = ConfigDict(extra="allow")

class EvaluationResult(BaseModel):
    run_id: UUID4
    status: Literal["completed", "failed", "cancelled"]
    metrics: RunMetrics
    summary: dict[str, Any] | None = None              # per-model rankings (matches the web side's EvaluationSummary)
    recommendations: dict[str, Any] | None = None      # three-tier recs if computed
    trace_id: str | None = None
    error_details: dict[str, dict[str, str]] | None = None  # { model_id: { code, message } }
```

### 7. `sandbox-spawn-request.schema.json`

**Direction:** Python Execution Plane → Sandbox Runtime (in-process call to `SandboxClient.spawn`, JSON-encoded onto sandbox stdin).
**Pydantic model:** `SandboxSpawnRequest`.
**Produced by:** `app/sandbox/sandbox_client.SandboxClient.spawn`.
**Consumed by:** `sandbox-image/entrypoint.main`.

```python
class SandboxLimits(BaseModel):
    memory_mb: int = 512
    cpu_limit: float = 1.0
    timeout_seconds: int = 300

class SandboxSpawnRequest(BaseModel):
    sandbox_id: str
    agent_config: dict[str, Any]
    task: dict[str, Any]
    tool_registry: list[dict[str, Any]] = Field(default_factory=list)
    limits: SandboxLimits = Field(default_factory=SandboxLimits)
```

## Validation Strategy

| Layer | Mechanism |
|-------|-----------|
| Inbound HTTP (`/internal/eval/run`) | FastAPI auto-validates via `EvalRunRequest` annotation. Bad payloads → 422. |
| Outbound HTTP (callbacks to web) | We always serialize via `model_dump_json()`. The web side validates via zod and rejects with 4xx if drift. |
| Trace events from the sandbox | `TraceRecorder.record(event: TraceEvent)` accepts a Pydantic instance only; raw dicts are parsed via `TraceEvent.model_validate` first. |
| Cross-language fixtures | `tests/contracts/` loads JSON files (shared with the web repo's `__tests__/fixtures/`) and parses them through the generated models. |

## Versioning

- Each schema's `$id` pins the wire version: e.g. `https://wisestackai.com/contracts/v1/eval-run-request.json`.
- Major version (`v1` → `v2`) means breaking change: must coordinate cross-repo PR + deployment ordering.
- Minor / additive changes stay on the same major; older clients ignore unknown fields (Pydantic with `extra="allow"` where appropriate).

## What this folder does NOT contain

- No code. Only the schemas, this design doc, the README, and the checksum manifest.
- No language-specific bindings. Bindings live in `services/execution-plane/app/core/schemas.py` (Python) and `wisestackai-web/src/lib/modules/cross-service-contracts/` (TS).
