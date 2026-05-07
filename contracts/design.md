# Cross-Service JSON Schemas — `contracts/`

## Purpose

Single source of truth for every wire format that crosses a service boundary. All four buckets — Frontend, Control Plane, Execution Plane, Sandbox Runtime — read from this folder. TypeScript types and Python Pydantic models are derived (or hand-mirrored) from these schemas.

## Why this exists

The spec in `docs/scratch/eval-requirements.md` §5 lists 7 contracts. Without a canonical, language-neutral source, drift between TS and Python types is inevitable. Keeping the JSON Schemas as the spec lets us:

- Validate payloads at every boundary at runtime.
- Generate (or mirror) types in TS and Python from the same source.
- Diff schema changes in PRs.

## Dependencies

- **Consumers:** `src/lib/modules/cross-service-contracts/` (TS), `services/execution-plane/app/core/schemas.py` (Python), `services/sandbox-runtime/sandbox-image/entrypoint.py`.
- **Producers:** none — this folder is the root of the contract tree.

## File Layout

```
contracts/
├── design.md                                      # this file
├── eval-run-request.schema.json                   # Control Plane → Execution Plane
├── execution-status-update.schema.json            # Execution Plane → Control Plane
├── trace-event.schema.json                        # Sandbox Runtime → Execution Plane
├── tool-call-payload.schema.json                  # nested in TraceEvent.payload
├── tool-result-payload.schema.json                # nested in TraceEvent.payload
├── evaluation-result.schema.json                  # Execution Plane → Control Plane
└── sandbox-spawn-request.schema.json              # Execution Plane → Sandbox Runtime
```

## Schema Inventory

### 1. `eval-run-request.schema.json`
**Direction:** Control Plane → Execution Plane
**Required:** `run_id`, `dataset`, `agent_config`
**Key fields:**
- `run_id: string` — UUID of the evaluation run (matches `evaluations._id` from MongoDB).
- `dataset: object` — normalized dataset payload (shape defined in execution plane's `DatasetNormalizer`).
- `agent_config: object` — model + provider + inference settings; includes `organization_id` for tenancy.
- `eval_config.matching_mode: "ordered" | "flexible" | "dag"` — how to compare expected vs actual traces.
- `eval_config.timeout_seconds: integer`
- `eval_config.max_retries: integer`
- `eval_config.metrics: string[]` — which metrics to compute (subset of `tool_accuracy`, `completion_rate`, `task_success_rate`, etc.).

### 2. `execution-status-update.schema.json`
**Direction:** Execution Plane → Control Plane
**Required:** `run_id`, `status`
**Key fields:**
- `run_id: string`
- `status: "queued" | "running" | "completed" | "failed" | "cancelled"`
- `progress: number` — 0..1 fraction complete.
- `message: string` — human-readable detail.
- `timestamp: string` — ISO-8601.

Status transitions are monotonic (no `running → queued`); the Control Plane rejects out-of-order updates.

### 3. `trace-event.schema.json`
**Direction:** Sandbox Runtime → Execution Plane (and forwarded to Control Plane via realtime gateway).
**Required:** `run_id`, `event_type`, `timestamp`
**Key fields:**
- `run_id: string`
- `event_type: "tool_call" | "tool_result" | "agent_message" | "error" | "state_update"`
- `timestamp: string`
- `payload: object` — shape depends on `event_type`; for `tool_call` see #4, for `tool_result` see #5.
- `step_id?: string` — opaque correlation across call/result pairs.
- `parent_step_id?: string` — for nested tool calls.

### 4. `tool-call-payload.schema.json`
**Required:** `tool_name`, `arguments`
**Key fields:**
- `tool_name: string`
- `arguments: object`
- `call_id: string` — links the call to the eventual result.

### 5. `tool-result-payload.schema.json`
**Required:** `tool_name`, `result`
**Key fields:**
- `tool_name: string`
- `result: object`
- `success: boolean`
- `duration_ms: number`
- `call_id: string` — must match a prior tool_call.

### 6. `evaluation-result.schema.json`
**Direction:** Execution Plane → Control Plane (one final `POST` per run; results inserted into `evaluationResults`).
**Required:** `run_id`, `metrics`, `status`
**Key fields:**
- `run_id: string`
- `status: "completed" | "failed" | "cancelled"`
- `metrics.tool_accuracy: number` (0..1)
- `metrics.completion_rate: number` (0..1)
- `metrics.task_success_rate: number` (0..1)
- `metrics.<custom>: number` — extensible per scenario.
- `summary: object` — per-model rankings (matches existing `EvaluationSummary` shape on the TS side).
- `recommendations?: object` — three-tier recommendation set if computed in Python.
- `trace_id?: string` — pointer into `trace-metadata` collection.
- `error_details?: { [model_id: string]: { code: string; message: string } }` — populated on partial failure.

### 7. `sandbox-spawn-request.schema.json`
**Direction:** Execution Plane → Sandbox Runtime
**Required:** `sandbox_id`, `agent_config`, `task`
**Key fields:**
- `sandbox_id: string`
- `agent_config: object` — model, provider keys (delivered via short-lived secrets), system prompt.
- `task: object` — single dataset record under evaluation.
- `tool_registry: array` — tool definitions; each has `{ name, type: "mock" | "real" | "hybrid", spec }`.
- `limits.memory_mb: integer`
- `limits.cpu_limit: number`
- `limits.timeout_seconds: integer`

## Versioning Strategy

- Each schema file pins `$id` to a versioned URL (e.g. `https://wisestackai.com/contracts/v1/eval-run-request.json`).
- Breaking changes bump major version (`v1` → `v2`); additive changes bump minor and stay backwards-compatible.
- Both TS and Python validators reject unknown `$schema` versions hard.

## Validation Tooling

- TS side: `zod` validators auto-generated by a small build script (`scripts/contracts-build-ts.ts`) under `src/lib/modules/cross-service-contracts/`.
- Python side: `datamodel-code-generator` produces Pydantic models into `services/execution-plane/app/core/schemas.py` from the JSON Schema files.
- CI step: regenerate both, fail if output differs from committed code (forces schema-first edits).

## Method-Level Detail

This folder is data, not code — no methods. The two consumer modules (`cross-service-contracts/` for TS, `app/core/schemas.py` for Python) document the actual class names exposed to application code.
