# Evaluation Platform — Web (Astro) Implementation Plan

> **Superseded for execution work.** The live plan is [`src-api/IMPLEMENTATION-PLAN.md`](../src-api/IMPLEMENTATION-PLAN.md).
>
> Withdrawn: BullMQ, Redis workers, sandbox containers, DeepEval, TruLens, LangSmith, and Bedrock SDKs. Do not implement those items from the sections below.
>
> Still in force: the web app submits to the execution plane and polls. Control-plane callbacks (`POST /api/internal/evaluations/{runId}/status|trace|result`) stay in the live plan. They are not a queue.

**Source spec:** [`docs/scratch/eval-requirements.md`](../docs/scratch/eval-requirements.md)

**Scope of this plan:** the **web/Astro project only** (this repo, `wisestackai-web`).

The full architecture has 4 buckets. The Python services (Execution Plane + Sandbox Runtime) are managed in a **separate project repository** (`wisestackai-api`). Their build plan + design docs live in [`python-service-plan/`](../python-service-plan/) — a self-contained handoff package designed to be copied into the Python project as its initial scaffold.

| Bucket | Project | Plan |
|---|---|---|
| **Frontend / UI** (TypeScript, Astro + Svelte 5) | this repo | this document |
| **Control Plane** (TypeScript, Astro API, poll) | this repo | [`src-api/IMPLEMENTATION-PLAN.md`](../src-api/IMPLEMENTATION-PLAN.md) |
| **Execution Plane** (Python / FastAPI) | this repo, `src-api/services/execution-plane/` | [`src-api/IMPLEMENTATION-PLAN.md`](../src-api/IMPLEMENTATION-PLAN.md) |

**Cross-cutting:** the seven JSON Schemas under [`contracts/`](../contracts/) are the **canonical source** for every wire format that crosses a service boundary. They are mirrored into the Python project; both sides validate inbound and outbound payloads against them. See [`contracts/README.md`](../contracts/README.md) for the sync workflow.

This document is the master plan **for the web side only**. Each newly-created module owns a `design.md` with class/method names and integration contracts. Existing modules that change are listed at the end with the diff scope.

---

## 1. Architectural Boundary Recap

```
Browser
  │
  ▼
Astro SSR + API   ◄────────  Realtime Gateway (SSE)        ◄── this repo
  │  (Control Plane)             ▲
  ├── Eval Orchestrator          │  trace events, status updates
  ├── Trace Metadata Store       │
  ├── Metrics Aggregation        │
  └── Job Queue (BullMQ + Redis) │
        │                        │
        │  HTTP POST              │ HTTP POST callbacks
        │  /internal/eval/run     │ /api/internal/evaluations/...
        ▼                        │
  ╔════════════════════════════════════════════════╗
  ║  Python Execution Plane (FastAPI)              ║   ◄── separate project
  ║  Sandbox Runtime (Docker)                      ║      (wisestackai-api)
  ╚════════════════════════════════════════════════╝
```

**Hard rules (from spec):**
- Frontend NEVER calls the Python services directly. Only Astro server routes do.
- Control Plane NEVER executes evaluations or runs tools.
- Execution Plane NEVER serves user-facing APIs or owns auth.
- Sandbox NEVER persists state or exposes public APIs.
- The Python project is **stateless** and never writes to MongoDB; persistence flows through Control Plane callbacks owned by this repo.

---

## 2. Module Inventory (web side)

### 2.1 New TypeScript modules (Control Plane)

| Path | Purpose | design.md |
|------|---------|-----------|
| `src/lib/modules/cross-service-contracts/` | Zod-validated TS types derived from `contracts/*.schema.json` | yes |
| `src/lib/modules/eval-orchestrator/` | BullMQ producer, dispatcher to Python Execution Plane, status monitor | yes |
| `src/lib/modules/trace-metadata/` | Trace metadata persistence + indexing (Mongo) | yes |
| `src/lib/modules/metrics-aggregation/` | Aggregate evaluation metrics, historical trend analysis | yes |
| `src/lib/modules/realtime/` | SSE gateway for live UI updates | yes |

### 2.2 New TypeScript / Svelte UI

| Path | Purpose | design.md |
|------|---------|-----------|
| `src/components/evaluations/trace/` | TraceViewer, TraceTimeline, TraceStep, DiffViewer | yes |
| `src/components/evaluations/metrics/` | MetricsDashboard, TrendChart, HistoricalComparison | yes |

### 2.3 New cross-cutting (this repo)

| Path | Purpose | design.md |
|------|---------|-----------|
| `contracts/` | **Canonical** JSON Schemas for inter-service contracts (mirrored to Python project) | yes |
| `infra/` | docker-compose, Redis config, env wiring; references the Python image as an external dependency | yes |

### 2.4 Existing modules that change

| Path | Change |
|------|--------|
| `src/lib/features/evaluations/workflows/runs/evaluation.service.ts` | Replace `runEvaluation` body with **enqueue** to `eval-orchestrator`; keep credit reservation, status transitions; remove inline mock execution. |
| `src/lib/features/evaluations/workflows/runs/evaluation.schema.ts` | Align statuses with spec (`queued`, `running`, `completed`, `failed`, `cancelled`); ensure `progress: { completed, total }` and per-model `errorDetails`. |
| `src/lib/features/evaluations/workflows/runs/evaluation.repository.ts` | Add `updateProgress`, `recordPerModelError`. |
| `src/pages/api/orgs/[orgId]/evaluations/[evaluationId]/run.ts` | Return **202 Accepted** with `runId`; clients poll status or subscribe via `/realtime`. |
| `src/pages/api/internal/evaluations/[runId]/status.ts` | NEW — accepts `ExecutionStatusUpdate` from Python (token-gated). |
| `src/pages/api/internal/evaluations/[runId]/trace.ts` | NEW — accepts batched `TraceEvent`s from Python (token-gated). |
| `src/pages/api/internal/evaluations/[runId]/result.ts` | NEW — accepts final `EvaluationResult` from Python (token-gated, idempotent). |
| `src/components/evaluations/EvaluationResultsDashboard.svelte` | Subscribe to live progress + trace stream via realtime gateway. |
| `src/components/evaluations/EvaluationWizard.svelte` | Step 5 (Execution) shows live progress from realtime gateway, not optimistic UI. |
| `docs/02-architecture/02-containers.md` | Replace single-process mention with 4-container diagram; note that Python services live in a separate repo. |
| `docs/03-modules/evaluation/module-context.md` | Update to reflect orchestration-only role; link out to new modules + Python service plan. |

### 2.5 Out of scope for this repo

The following are tracked in the Python project's plan ([`python-service-plan/IMPLEMENTATION-PLAN.md`](../python-service-plan/IMPLEMENTATION-PLAN.md)):

- Anything under `services/execution-plane/` (FastAPI app, dataset normalizer, runtime, engine, adapters).
- Sandbox containers. `python-service-plan/services/sandbox-runtime/` is withdrawn.
- Pydantic model generation from `contracts/`.

This repo does **not** contain a `services/` directory; the Python project owns it.

---

## 3. Phased Rollout (web side)

Each phase ends with a runnable, demoable state. Earlier phases unblock later ones.

### Phase A — Contracts + Infra Foundation (1 week)

**Outcomes:** JSON schemas frozen and committed. Redis, BullMQ, and a separate Python repo are withdrawn. The execution plane is `src-api/services/execution-plane/`.

- [ ] **A1** `contracts/` — write 7 JSON Schemas from §5 of `eval-requirements.md` (`EvalRunRequest`, `ExecutionStatusUpdate`, `TraceEvent`, `ToolCallPayload`, `ToolResultPayload`, `EvaluationResult`, `SandboxSpawnRequest`).
- [ ] **A2** `contracts/.checksums.txt` — sha256 manifest committed; CI step verifies.
- [ ] **A3** `src/lib/modules/cross-service-contracts/` — TS types + zod validators derived from JSON schemas (commit generated output, regenerate via script).
- [ ] **A4** Withdrawn. Do not add a BullMQ `eval-worker` or Redis for evaluations.
- [ ] **A5** Add `bullmq` + `ioredis` to `package.json`; add Redis URL to `src/lib/config.ts` (`REDIS_URL`).
- [ ] **A6** Document the 4-bucket architecture in `docs/02-architecture/05-eval-pipeline.md` (with link to `python-service-plan/`).
- [ ] **A7** Sync the schemas into the Python project (manual copy on first round; see `contracts/README.md`).

**Verification:** `docker compose up` brings up mongo + redis + web; `pnpm test` passes on the cross-service-contracts module. Synced Python copy passes its checksum check.

---

### Phase B — Control Plane Orchestrator (1 week)

**Outcomes:** Eval runs are enqueued; old sync mock execution removed; status transitions still work; UI continues to display completed runs (a stub Python service is enough for now — Phase 1 of the Python plan).

- [ ] **B1** Withdrawn. Do not build a BullMQ orchestrator. `EvaluationService` already submits and polls.
- [ ] **B2** Refactor `evaluation.service.ts.runEvaluation`:
  - Validate + reserve credits (existing).
  - Build `EvalRunRequest` payload from evaluation doc (validated by `cross-service-contracts`).
  - Call `EvalOrchestratorService.enqueue(payload)`.
  - Set status to `queued`; return immediately.
- [ ] **B3** Add **internal callback endpoints** (token-gated by `INTERNAL_SERVICE_TOKEN`):
  - `POST /api/internal/evaluations/:runId/status` — `ExecutionStatusUpdate`.
  - `POST /api/internal/evaluations/:runId/trace` — batched `TraceEvent`s.
  - `POST /api/internal/evaluations/:runId/result` — final `EvaluationResult` (idempotent).
- [ ] **B4** Update `POST /api/orgs/:orgId/evaluations/:evaluationId/run` to return `202 Accepted { runId }`.
- [ ] **B5** Add `EvaluationStatus = "queued" | "running" | "completed" | "failed" | "cancelled"`; migrate existing data (`pending` → `queued`) via `src/lib/db/migrations/004-evaluation-status-rename.ts`.
- [ ] **B6** Add `progress: { completed, total }` updates from status callback handler.
- [ ] **B7** Withdrawn. There is no eval worker process.
- [ ] **B8** Update `evaluations.test.ts` and friends to assert 202 + later poll for completed status (use a fake worker in tests).

**Verification:** Create evaluation → POST run → response is 202 with `runId` → DB shows `queued` → Phase-1 Python service flips it to `completed` via callback.

---

### Phase C — Trace Metadata + Realtime Streaming (1 week)

**Outcomes:** Traces persisted in MongoDB metadata collections; UI subscribes to live trace events; diff viewer shows expected vs actual.

- [ ] **C1** `src/lib/modules/trace-metadata/` — collections `traces`, `traceEvents`; `TraceMetadataService.recordEvent`, `.getTraceForRun`, `.queryEvents`, `.diffTraces`.
- [ ] **C2** `src/lib/modules/realtime/` — SSE endpoint `GET /api/orgs/:orgId/evaluations/:runId/stream`; `RealtimeEventBus` interface (in-process default; future Redis Pub/Sub swap).
- [ ] **C3** The trace-callback handler from B3 publishes events to the `RealtimeEventBus` after persisting metadata.
- [ ] **C4** `src/components/evaluations/trace/` — TraceViewer + TraceTimeline + TraceStep + various Card components + DiffViewer (Svelte 5 runes).
- [ ] **C5** `EvaluationResultsDashboard.svelte` adds a "Trace" tab; `EvaluationWizard.svelte` Step 5 streams live progress.

**Verification:** Open a running eval in the UI → see step-by-step tool calls appear live → view diff between expected vs actual trace for any sample.

---

### Phase D — Metrics Aggregation + Trend UI (1 week)

**Outcomes:** Historical trend dashboards; "what changed since last run?" view; continuous-evaluation hooks.

- [ ] **D1** `src/lib/modules/metrics-aggregation/` — collections `metrics_runs`, `metrics_rollups`; `MetricsAggregationService.recordRun`, `.queryTrend`, `.compareRuns(runIdA, runIdB)`, `.rankModels`, `.whatChanged`.
- [ ] **D2** Result-callback handler from B3 invokes `MetricsAggregationService.recordRun` after persisting the result.
- [ ] **D3** `src/components/evaluations/metrics/` — MetricsDashboard, TrendChart (sparkline), HistoricalComparison (side-by-side run diff), ModelRankingTable, MetricCard, ParetoChart.
- [ ] **D4** Withdrawn. Do not schedule repeat runs with BullMQ. Drift submits a normal eval run from the web app.

**Verification:** Org dashboard shows tool_accuracy / completion_rate / task_success_rate trends across last N runs; toggle continuous → next scheduled run appears in queue.

---

### Phase E — Production Hardening (1 week)

**Outcomes:** Auth + observability + ops stories complete on the web side.

- [ ] **E1** Token rotation story for `INTERNAL_SERVICE_TOKEN` (env var → secret manager swap).
- [ ] **E2** Structured logs (`run_id` correlation across web routes + worker).
- [ ] **E3** Sentry on the worker + the internal callback routes (env-gated).
- [ ] **E4** Rate limit on internal callback routes (per `runId`, per IP) so a misbehaving Python replica can't DoS the web side.
- [ ] **E5** SSE backpressure: cap concurrent SSE connections per org; drop oldest on overflow.
- [ ] **E6** Run a chaos test: kill the Python service mid-run → `StatusMonitor` flips run to `failed` after grace period; credits refunded; UI shows error state.

**Verification:** All chaos scenarios green. Logs include `run_id` everywhere. Rate limit + backpressure verified under k6 load.

---

## 4. Sequencing & Dependencies

```mermaid
graph LR
    A[Phase A: Contracts + Infra] --> B[Phase B: Control Plane Orchestrator]
    B --> C[Phase C: Trace Metadata + Realtime]
    B --> D[Phase D: Metrics Aggregation + Trend UI]
    C --> E[Phase E: Production Hardening]
    D --> E

    %% Cross-project dependency (Python plan)
    A -. shared schemas .-> P1[Python Phase 1: Contracts + Scaffold]
    B -. callback URLs .-> P1
    C -. trace events .-> P3[Python Phase 3: Sandbox Runtime]
    D -. real metrics .-> P4[Python Phase 4: Real Inference]
```

**Critical path on the web side:** A → B → C → E (≈ 4 weeks single-engineer estimate). D parallelises with C once B lands.

**Cross-project sync points:**
- After web Phase A: hand the schemas to Python team; both sides freeze on the same contracts.
- After web Phase B: web side accepts callbacks; Python team can start sending real status updates from their Phase 1.
- Trace events for a completed runtime eval are available from `GET /evals/{id}/trace`. There is no sandbox phase.
- After web Phase D: metrics dashboards are ready; Python's real-inference phase fills them with non-mock data.

---

## 5. Backwards Compatibility & Migration

- The current synchronous `runEvaluation` mock path stays alive **only through Phase B**; once Python's Phase 1 lands, the Python service is the sole executor.
- Existing data with `status = "pending"` is migrated to `"queued"` in `src/lib/db/migrations/004-evaluation-status-rename.ts` during Phase B.
- Existing `recommendations` shape (`EvaluationRecommendationSet`) stays unchanged — Python computes the same shape and posts it via callback.
- Old `/run` route signature stays POST; only the **response code** flips from 200 → 202 and the body contains `runId` only (results no longer inline).

---

## 6. Cross-Cutting Concerns

| Concern | Decision |
|---------|----------|
| Auth between services | Shared `INTERNAL_SERVICE_TOKEN` env var; only Python services can hit `/api/internal/*` routes. Web layer enforces. |
| Tenancy | `organizationId` flows through `EvalRunRequest.agent_config.organization_id`; Python never queries Mongo directly — all writes go back via callback. |
| Idempotency | `run_id` is canonical; status callbacks are idempotent (status transitions are monotonic; web rejects regressions with 409). |
| Observability | Each web service emits structured JSON logs with `run_id` correlation. |
| Failure modes | Python failure → web Control Plane refunds credits, marks `failed`, stores `errorDetails`. Sandbox kill → run fails, no leaked containers (Python responsibility). |
| Scaling | Web app scales as a stateless HTTP service. The execution plane uses one process until Postgres leases are the deploy gate. There is no BullMQ consumer. |

---

## 7. Definition of Done (per phase)

A phase is done when:

1. All `design.md` items are implemented.
2. New tests cover the new code paths (Vitest).
3. `docker compose up` runs the full stack on a fresh checkout (including the externally-published Python image).
4. The checklist items above are checked off.
5. The corresponding `module-context.md` (under `docs/03-modules/`) is updated for any module that changes ownership / public API.

---

## 8. Where to Look Next

Start in this order — each `design.md` is the authoritative spec for that module.

**Web (this repo):**

1. [`contracts/README.md`](../contracts/README.md) — sync workflow & ownership; **read first**.
2. [`contracts/design.md`](../contracts/design.md) — schema inventory.
3. [`infra/design.md`](../infra/design.md) — get the local stack running.
4. [`src/lib/modules/cross-service-contracts/design.md`](../src/lib/modules/cross-service-contracts/design.md)
5. [`src/lib/modules/eval-orchestrator/design.md`](../src/lib/modules/eval-orchestrator/design.md)
6. [`src/lib/modules/trace-metadata/design.md`](../src/lib/modules/trace-metadata/design.md)
7. [`src/lib/modules/realtime/design.md`](../src/lib/modules/realtime/design.md)
8. [`src/components/evaluations/trace/design.md`](../src/components/evaluations/trace/design.md)
9. [`src/lib/modules/metrics-aggregation/design.md`](../src/lib/modules/metrics-aggregation/design.md)
10. [`src/components/evaluations/metrics/design.md`](../src/components/evaluations/metrics/design.md)

**Python (separate project handoff package):**

1. [`python-service-plan/README.md`](../python-service-plan/README.md) — handoff overview.
2. [`python-service-plan/IMPLEMENTATION-PLAN.md`](../python-service-plan/IMPLEMENTATION-PLAN.md) — phased build plan for the Python project.
3. [`python-service-plan/contracts/README.md`](../python-service-plan/contracts/README.md) — mirror of the schemas, with sync rules.
4. [`python-service-plan/services/execution-plane/design.md`](../python-service-plan/services/execution-plane/design.md)
5. Sandbox design is withdrawn. Do not implement `python-service-plan/services/sandbox-runtime/design.md`.
