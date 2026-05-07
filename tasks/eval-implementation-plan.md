# Evaluation Platform — 4-Bucket Architecture Implementation Plan

**Source spec:** [`docs/scratch/eval-requirements.md`](../docs/scratch/eval-requirements.md)

**Goal:** Re-architect the evaluation pipeline from a synchronous in-process mock executor into the four-bucket production architecture defined in the spec:

1. **Frontend / UI** — TypeScript (Astro + Svelte 5) — *exists, needs trace + metrics + streaming additions*
2. **Control Plane** — TypeScript (Astro API + BullMQ orchestrator) — *exists, needs orchestrator, queue, trace store, realtime gateway*
3. **Execution Plane** — Python (FastAPI service) — **new service**
4. **Sandbox Runtime** — Docker (ephemeral isolated containers) — **new service**

This document is the master plan. Each newly-created module owns a `design.md` with class/method names and integration contracts. Existing modules that change are listed at the end with the diff scope.

---

## 1. Architectural Boundary Recap

```
Browser
  │
  ▼
Astro SSR + API  ◄────────  Realtime Gateway (SSE/WebSocket)
  │  (Control Plane)             ▲
  ├── Eval Orchestrator          │  trace events, status updates
  ├── Trace Metadata Store       │
  ├── Metrics Aggregation        │
  └── Job Queue (BullMQ + Redis) │
        │                        │
        ▼                        │
  Python Execution Plane (FastAPI)
        │
        ├── Dataset Normalizer
        ├── Evaluation Runtime
        ├── Trace Recorder
        ├── Evaluation Engine (tool_accuracy, completion_rate, task_success_rate)
        └── Framework Adapters (DeepEval, TruLens, LangSmith)
                │
                ▼
          Sandbox Runtime (Docker)
            ├── Agent Execution
            ├── Tool Injection
            └── Trace Streaming
```

**Hard rules** (from spec):
- Frontend NEVER calls Python services directly.
- Control Plane NEVER executes evaluations or runs tools.
- Execution Plane NEVER serves user-facing APIs or owns auth.
- Sandbox NEVER persists state or exposes public APIs.

---

## 2. Module Inventory

### 2.1 New TypeScript modules (Control Plane)

| Path | Purpose | design.md |
|------|---------|-----------|
| `src/lib/modules/cross-service-contracts/` | TS types generated from canonical JSON schemas | yes |
| `src/lib/modules/eval-orchestrator/` | BullMQ producer, dispatcher to Execution Plane, status monitor | yes |
| `src/lib/modules/trace-metadata/` | Trace metadata persistence + indexing | yes |
| `src/lib/modules/metrics-aggregation/` | Aggregate evaluation metrics, historical trend analysis | yes |
| `src/lib/modules/realtime/` | SSE + WebSocket gateway for live UI updates | yes |

### 2.2 New TypeScript / Svelte UI

| Path | Purpose | design.md |
|------|---------|-----------|
| `src/components/evaluations/trace/` | TraceViewer, TraceTimeline, TraceStep, DiffViewer | yes |
| `src/components/evaluations/metrics/` | MetricsDashboard, TrendChart, HistoricalComparison | yes |

### 2.3 New Python service

| Path | Purpose | design.md |
|------|---------|-----------|
| `services/execution-plane/` | FastAPI service: dataset normalizer, runtime, engine, adapters | yes |

### 2.4 New Sandbox Runtime

| Path | Purpose | design.md |
|------|---------|-----------|
| `services/sandbox-runtime/` | Docker base image + Python sandbox manager | yes |

### 2.5 New cross-cutting

| Path | Purpose | design.md |
|------|---------|-----------|
| `contracts/` | Canonical JSON Schemas for inter-service contracts | yes |
| `infra/` | docker-compose, Redis config, env wiring | yes |

### 2.6 Existing modules that change

| Path | Change |
|------|--------|
| `src/lib/modules/evaluations/evaluation.service.ts` | Replace `runEvaluation` body with **enqueue** to `eval-orchestrator`; keep credit reservation, status transitions; remove inline mock execution. |
| `src/lib/modules/evaluations/evaluation.schema.ts` | Align statuses with spec (`queued`, `running`, `completed`, `failed`, `cancelled`); ensure `progress: { completed, total }` and per-model `errorDetails`. |
| `src/lib/modules/evaluations/evaluation.repository.ts` | Add `updateProgress`, `recordPerModelError`. |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/run.ts` | Return **202 Accepted** with run_id; clients poll status or subscribe via `/realtime`. |
| `src/components/evaluations/EvaluationResultsDashboard.svelte` | Subscribe to live progress + trace stream via realtime gateway. |
| `src/components/evaluations/EvaluationWizard.svelte` | Step 5 (Execution) shows live progress from realtime gateway, not optimistic UI. |
| `docs/02-architecture/02-containers.md` | Replace single-process mention with 4-container diagram. |
| `docs/03-modules/evaluation/module-context.md` | Update to reflect orchestration-only role; link out to new modules. |

---

## 3. Phased Rollout

Each phase ends with a runnable, demoable state. Earlier phases unblock later ones.

### Phase A — Contracts + Infra Foundation (1 week)
**Outcomes:** JSON schemas frozen; Redis/BullMQ stood up; docker-compose for local dev.

- [ ] **A1** `contracts/` — write 7 JSON Schemas from §5 of `eval-requirements.md` (EvalRunRequest, ExecutionStatusUpdate, TraceEvent, ToolCallPayload, ToolResultPayload, EvaluationResult, SandboxSpawnRequest).
- [ ] **A2** `src/lib/modules/cross-service-contracts/` — TS types generated/hand-mirrored from JSON schemas + zod validators for runtime parsing.
- [ ] **A3** `infra/docker-compose.yml` — services: `mongo`, `redis`, `web` (Astro), `execution-plane` (FastAPI), `sandbox-runner` (image only).
- [ ] **A4** Add `bullmq` + `ioredis` to `package.json`; add Redis URL to `src/lib/config.ts` (`REDIS_URL`).
- [ ] **A5** Document the 4-bucket architecture in `docs/02-architecture/05-eval-pipeline.md`.

**Verification:** `docker compose up` brings up mongo + redis + web; `pnpm test` passes on cross-service-contracts module.

---

### Phase B — Control Plane Orchestrator (1 week)
**Outcomes:** Eval runs are enqueued; old sync mock execution removed; status transitions still work; UI continues to display completed runs (mock results path is now in Python).

- [ ] **B1** `src/lib/modules/eval-orchestrator/` — `EvalOrchestratorService` (enqueue, monitor, cancel), `EvalQueue` (BullMQ wrapper), `ExecutionPlaneClient` (HTTP client to FastAPI).
- [ ] **B2** Refactor `evaluation.service.ts.runEvaluation`:
  - Validate + reserve credits (existing).
  - Build `EvalRunRequest` payload from evaluation doc.
  - Call `EvalOrchestratorService.enqueue(payload)`.
  - Set status to `queued`; return immediately.
- [ ] **B3** Add **status callback endpoint** `POST /api/internal/evaluations/:runId/status` (only callable from Execution Plane; protected by shared `INTERNAL_SERVICE_TOKEN`).
- [ ] **B4** Update `POST /api/orgs/:orgId/evaluations/:evaluationId/run` to return `202 Accepted { runId }`.
- [ ] **B5** Add `EvaluationStatus = "queued" | "running" | "completed" | "failed" | "cancelled"`; migrate existing data (`pending` → `queued`).
- [ ] **B6** Add `progress: { completed, total }` updates from status callback.
- [ ] **B7** Worker entry point: `scripts/eval-worker.ts` (long-running BullMQ consumer that calls Execution Plane).

**Verification:** Create evaluation → POST run → response is 202 with runId → DB shows `queued` → mock-execution-plane (still in TS for now) flips it to `completed` via callback.

---

### Phase C — Python Execution Plane MVP (2 weeks)
**Outcomes:** A FastAPI service running in Docker that accepts `EvalRunRequest`, executes mock results (no real inference yet), posts back `ExecutionStatusUpdate`, persists `EvaluationResult` payloads via callback to Control Plane.

- [ ] **C1** `services/execution-plane/` — FastAPI scaffold:
  - `app/main.py` — app factory
  - `app/api/eval.py` — `POST /internal/eval/run`, `POST /internal/eval/cancel`, `GET /internal/eval/status/{run_id}`
  - `app/core/schemas.py` — Pydantic models from JSON schemas
  - `app/core/dataset_normalizer.py` — `DatasetNormalizer.normalize(dataset_dict) -> NormalizedDataset`
  - `app/core/evaluation_runtime.py` — `EvaluationRuntime.run(req: EvalRunRequest) -> EvaluationResult`
  - `app/core/trace_recorder.py` — `TraceRecorder.record(event: TraceEvent)`
  - `app/core/evaluation_engine.py` — `EvaluationEngine.score(actual, expected, mode)` for tool_accuracy / completion_rate / task_success_rate
  - `app/clients/control_plane_client.py` — `ControlPlaneClient.post_status(...)`, `ControlPlaneClient.post_result(...)`
- [ ] **C2** `services/execution-plane/Dockerfile` + `pyproject.toml` (deps: fastapi, uvicorn, pydantic, httpx, deepeval optional).
- [ ] **C3** Wire BullMQ worker (`scripts/eval-worker.ts`) to call FastAPI `POST /internal/eval/run`.
- [ ] **C4** Mock execution path identical to current TS mock; produces realistic per-sample results.
- [ ] **C5** Adapter interface stub `app/adapters/base.py` + no-op `deepeval_adapter.py`, `trulens_adapter.py`, `langsmith_adapter.py`.

**Verification:** End-to-end POST run → BullMQ → Python → callback → `completed` with results visible in UI. Same data shape as current mock results.

---

### Phase D — Sandbox Runtime (1.5 weeks)
**Outcomes:** Python service spawns ephemeral Docker containers per agent run; sandbox streams trace events; sandbox is destroyed after run.

- [ ] **D1** `services/sandbox-runtime/sandbox-image/` — base Dockerfile (python:3.12-slim + tracing harness + entrypoint).
- [ ] **D2** `entrypoint.py` — accepts `SandboxSpawnRequest` via stdin/env, runs agent, emits trace events.
- [ ] **D3** `services/sandbox-runtime/orchestrator/sandbox_manager.py` — `SandboxManager.spawn(req)`, `.stream_trace(sandbox_id)`, `.destroy(sandbox_id)` (Docker SDK for Python).
- [ ] **D4** `tool_injector.py` — `ToolInjector.materialize(tool_registry)` produces tool stubs/mocks/real adapters.
- [ ] **D5** `resource_limiter.py` — applies CPU/memory/timeout from `limits` field; uses Docker `--cpus`, `--memory`, network isolation.
- [ ] **D6** Wire `EvaluationRuntime` to use `SandboxManager` for any record whose `agent_config.requires_sandbox === true`. Records without sandbox needs (pure scoring) still run in-process inside Execution Plane.

**Verification:** Run an agent eval that uses tool calls → trace shows tool_call/tool_result events streamed live → sandbox is destroyed after run → no leaked containers.

---

### Phase E — Trace Metadata + Realtime Streaming (1 week)
**Outcomes:** Traces persisted in MongoDB (metadata) + object storage (full payloads optional later); UI subscribes to live trace events; diff viewer shows expected vs actual.

- [ ] **E1** `src/lib/modules/trace-metadata/` — collections `traces`, `traceEvents`; `TraceMetadataService.recordEvent`, `.getTraceForRun`, `.queryEvents`.
- [ ] **E2** `src/lib/modules/realtime/` — SSE endpoint `GET /api/orgs/:orgId/evaluations/:runId/stream`; subscribe pattern published from status callback handler.
- [ ] **E3** `src/components/evaluations/trace/` — TraceViewer + TraceTimeline + TraceStep + DiffViewer Svelte 5 components.
- [ ] **E4** `EvaluationResultsDashboard.svelte` adds a "Trace" tab; `EvaluationWizard.svelte` Step 5 streams live progress.

**Verification:** Open a running eval in the UI → see step-by-step tool calls appear live → view diff between expected vs actual trace for any sample.

---

### Phase F — Real Inference + Framework Adapters (1.5 weeks)
**Outcomes:** Replace mock results with real provider API calls; DeepEval scoring optional; LangSmith trace ingestion.

- [ ] **F1** `app/core/inference_client.py` — provider-agnostic OpenAI/Anthropic/Bedrock client (uses model registry config from Control Plane).
- [ ] **F2** `app/adapters/deepeval_adapter.py` — wire DeepEval metrics where applicable (faithfulness, answer_relevancy).
- [ ] **F3** `app/adapters/langsmith_adapter.py` — optional ingest of LangSmith traces.
- [ ] **F4** Cost + latency tracking per inference; persisted in `EvaluationResult` metadata.
- [ ] **F5** Retry + output normalization per spec §8.

**Verification:** Run a real eval against `gpt-4o-mini` + `claude-3-5-haiku` against a small golden dataset; results show real (non-mock) scores, real latency, real cost.

---

### Phase G — Metrics Aggregation + Trend UI (1 week)
**Outcomes:** Historical trend dashboards; "what changed since last run?" view; continuous-evaluation hooks.

- [ ] **G1** `src/lib/modules/metrics-aggregation/` — `MetricsAggregationService.computeOrgMetrics`, `.getTrendForModel`, `.compareRuns(runIdA, runIdB)`.
- [ ] **G2** `src/components/evaluations/metrics/` — MetricsDashboard, TrendChart (sparkline), HistoricalComparison (side-by-side run diff).
- [ ] **G3** Hook into continuousEvaluation toggle on evaluation doc → schedule recurring runs via BullMQ repeat jobs.

**Verification:** Org dashboard shows tool_accuracy / completion_rate / task_success_rate trends across last N runs; toggle continuous → next scheduled run appears in queue.

---

## 4. Sequencing & Dependencies

```mermaid
graph LR
    A[Phase A: Contracts + Infra] --> B[Phase B: Control Plane Orchestrator]
    A --> C[Phase C: Python Execution Plane MVP]
    B --> C
    C --> D[Phase D: Sandbox Runtime]
    C --> E[Phase E: Trace Metadata + Realtime]
    D --> E
    E --> F[Phase F: Real Inference + Adapters]
    E --> G[Phase G: Metrics Aggregation + Trend UI]
    F --> G
```

**Critical path:** A → B → C → E → F (≈ 6.5 weeks single-engineer estimate). D and G can parallelise once C lands.

---

## 5. Backwards Compatibility & Migration

- The current synchronous `runEvaluation` mock path stays alive **only through Phase B**; once Phase C lands the Python service is the sole executor.
- Existing data with `status = "pending"` is migrated to `"queued"` in a one-shot migration during Phase B (see `src/lib/db/migrations/004-evaluation-status-rename.ts`).
- Existing `recommendations` shape (`EvaluationRecommendationSet`) stays unchanged — Python computes the same shape and posts via callback.
- Old `/run` route signature stays POST; only the **response code** flips from 200 → 202 and the body now contains `runId` only (results no longer inline).
- `evaluations.test.ts` and friends update to assert 202 + later poll for completed status (use a fake worker in tests).

---

## 6. Cross-Cutting Concerns

| Concern | Decision |
|---------|----------|
| Auth between services | Shared `INTERNAL_SERVICE_TOKEN` env var; only Execution Plane can hit `/api/internal/*` routes. |
| Tenancy | `organizationId` flows through `EvalRunRequest.agent_config.organization_id`; Python never queries Mongo directly — all writes go back via callback. |
| Idempotency | `run_id` is canonical; status callbacks are idempotent (status transitions are monotonic). |
| Observability | Each service emits structured JSON logs with `run_id` correlation. |
| Failure modes | Python failure → Control Plane refunds credits, marks `failed`, stores `errorDetails`. Sandbox kill → run fails, no leaked containers. |
| Scaling | Execution Plane is stateless; horizontal scale by running N FastAPI replicas. Sandbox runtime scale = number of Docker hosts (later: K8s Jobs). |

---

## 7. Definition of Done (per phase)

A phase is done when:
1. All `design.md` items are implemented.
2. New tests cover the new code paths (Vitest for TS, pytest for Python).
3. `docker compose up` runs the full stack on a fresh checkout.
4. `tasks/eval-implementation-plan.md` checklist items above are checked off.
5. The corresponding `module-context.md` (under `docs/03-modules/`) is updated for any module that changes ownership / public API.

---

## 8. Where to Look Next

Start in this order — each `design.md` is the authoritative spec for that module.

1. [`contracts/design.md`](../contracts/design.md) — read first; everything else depends on these schemas.
2. [`infra/design.md`](../infra/design.md) — get the local stack running.
3. [`src/lib/modules/cross-service-contracts/design.md`](../src/lib/modules/cross-service-contracts/design.md)
4. [`src/lib/modules/eval-orchestrator/design.md`](../src/lib/modules/eval-orchestrator/design.md)
5. [`services/execution-plane/design.md`](../services/execution-plane/design.md)
6. [`services/sandbox-runtime/design.md`](../services/sandbox-runtime/design.md)
7. [`src/lib/modules/trace-metadata/design.md`](../src/lib/modules/trace-metadata/design.md)
8. [`src/lib/modules/realtime/design.md`](../src/lib/modules/realtime/design.md)
9. [`src/components/evaluations/trace/design.md`](../src/components/evaluations/trace/design.md)
10. [`src/lib/modules/metrics-aggregation/design.md`](../src/lib/modules/metrics-aggregation/design.md)
11. [`src/components/evaluations/metrics/design.md`](../src/components/evaluations/metrics/design.md)
