# Eval Module — Phased Web Implementation Plan (Mock-First)

> **Superseded for execution work.** The live plan is [`src-api/IMPLEMENTATION-PLAN.md`](../../apps/execution-plane/docs/archive/implementation-plan.md).
>
> Withdrawn: BullMQ, Redis, `eval-orchestrator` as a queue, sandbox containers, DeepEval, TruLens, LangSmith, and Bedrock SDKs. The web services already POST to the execution plane and poll. Do not add a worker to replace that.
>
> Control-plane callbacks stay. They are specified in the live plan and are not tied to BullMQ. Unchecked callback routes below are that phase, not a reason to introduce a queue.

**Master plan:** [`docs/plans/eval-implementation-plan.md`](./eval-implementation-plan.md)
**Source spec:** [`docs/scratch/eval-requirements.md`](../scratch/eval-requirements.md)
**Scope:** Web/Astro project only (`wisestackai-web`). Python project (`wisestackai-api`) is mocked.

This document is the **actionable execution plan**. The master plan defines the architectural target; this plan sequences delivery into shippable slices, with a **mock Execution Plane** as a first-class artifact so the web app can be developed and tested independently of the Python project.

---

## 1. Goals

1. Implement the eval module incrementally per the master plan (Phases A–E), each phase ending in a runnable, verifiable state.
2. Replace direct dependency on the Python Execution Plane with a **mock service** living outside `src/`, startable/stoppable independently.
3. Keep the cutover to the real Python service a **pure environment switch** (`EXECUTION_PLANE_URL`) — no code branches in `src/`.

## 2. Constraints

- The mock service lives at `test/support/execution-plane/` and has its own `package.json`.
- Mock honours the same JSON Schemas (`contracts/*.schema.json`) and the same auth (`INTERNAL_SERVICE_TOKEN`) as the real service.
- The Control Plane talks to the mock over HTTP. The isolation check enforces this boundary.
- Each phase is independently mergeable with passing tests + a manual smoke verifying the phase outcome.

---

## 3. Phase Roadmap (high-level)

| Phase | Outcome | Master-plan map | Est. |
|------|---------|------------------|------|
| **0** | Schemas + zod validators + mock server skeleton (status callbacks only) | A1–A3, A5 + new mock | 3 d |
| **1** | Control Plane orchestrator end-to-end against mock; UI flips queued → running → completed | A4, A6, B1–B8 | 4 d |
| **2** | Trace persistence + SSE realtime; trace UI live-driven by mock | C1–C5 | 4 d |
| **3** | Metrics aggregation + trend UI driven by mock | D1–D4 | 3 d |
| **4** | Web-side hardening (logs, rate limit, SSE backpressure, chaos via mock control endpoints) | E1–E6 | 3 d |
| **5** | Cutover: flip `EXECUTION_PLANE_URL` to real Python service; mock retained for tests | A7 + cross-project sync | 1 d |

Critical path on the web side is unchanged: 0 → 1 → 2 → 4 → 5. Phase 3 parallelises with Phase 2 once Phase 1 lands.

---

## 4. Phase 0 — Contracts + Mock Foundation

**Outcome:** JSON Schemas committed; zod validators in place; mock Execution Plane responds to a valid `EvalRunRequest` and posts `running` → `completed` callbacks to a stub URL. Web side is otherwise untouched.

### 4.1 Contracts
- [x] **0.1** Write the seven JSON Schemas under `contracts/` (per `contracts/design.md` §Schema Inventory). Pin `$id` versions.
- [x] **0.2** Add `contracts/.checksums.txt` (sha256 manifest); add `scripts/contracts-check.ts` invoked from `pnpm test:contracts`.
- [x] **0.3** Build `apps/control-plane/src/lib/modules/cross-service-contracts/` per its `design.md` (zod validators + parsers + `ContractValidationError`). _Note: codegen script (`contracts-build-ts.ts`) deferred — schemas are hand-mirrored with checksum drift detection. Promote to codegen when contracts churn settles._

### 4.2 Mock service skeleton
- [x] **0.4** Create `test/support/execution-plane/` (own `package.json`, `tsconfig.json` extending root, `README.md`).
- [x] **0.5** `src/server.ts` — Node `http` server (no Express dep); routes registered in `src/routes.ts`:
  - `POST /internal/eval/run` (validates payload via cross-service-contracts; returns `202 Accepted`; spawns scenario runner).
  - `POST /internal/eval/cancel`.
  - `GET /internal/eval/status/:run_id`.
  - `GET /healthz`.
- [x] **0.6** `src/auth.ts` — bearer-token check using `INTERNAL_SERVICE_TOKEN`.
- [x] **0.7** `src/callback-client.ts` — outbound `POST` to `${CONTROL_PLANE_CALLBACK_URL}/api/internal/evaluations/:run_id/{status,trace,result}` with the same bearer.
- [x] **0.8** `src/scenarios/index.ts` registry + initial `success-fast.ts` (running → completed, deterministic mock metrics).
- [x] **0.9** `src/job-registry.ts` — in-memory `run_id → { status, abort }` map.
- [x] **0.10** `apps/control-plane/src/test-harness.ts` — programmatic `startMockForTest({ scenario, port? })` returning `{ url, stop() }` for vitest.

### 4.3 Wiring
- [x] **0.11** Root `package.json` scripts: `mock:execution-plane`, `dev:full` (via `concurrently`), `test:contracts`, `check:isolation`.
- [x] **0.12** `.env` adds `EXECUTION_PLANE_URL=http://localhost:8001`, `INTERNAL_SERVICE_TOKEN=dev-token`, `CONTROL_PLANE_CALLBACK_URL=http://localhost:4321`, `MOCK_DEFAULT_SCENARIO=success-fast`, `MOCK_LOG_LEVEL=info`.
- [x] **0.13** Isolation guard: `scripts/check-mock-isolation.ts` (run via `pnpm check:isolation`) fails CI if `src/` imports from `mocks/`.

### 4.4 Verification — done

- ✅ `curl -X GET localhost:8001/healthz` → `200 {"status":"ok","scenarios":0}`.
- ✅ `curl -X POST localhost:8001/internal/eval/run -H "Authorization: Bearer dev-token" -d @test/support/execution-plane/fixtures/eval-run-request.success.json` → `202 {"run_id":"fixture-success-001","scenario":"success-fast"}`.
- ✅ Same call without bearer → `401`.
- ✅ Mock end-to-end test (`test/support/execution-plane/__tests__/server.test.ts`) drives a stub Control Plane receiver and asserts `running → completed → result` callback sequence + cancel-mid-flight emits `cancelled`.
- ✅ `pnpm test:run` — **297 tests passed** (26 new contract validators, 5 new mock e2e, 266 pre-existing unchanged).
- ✅ `pnpm test:contracts` and `pnpm check:isolation` both green.
- ✅ `pnpm build` succeeds; `pnpm astro check` reports zero new errors in Phase-0 files (22 pre-existing test-file errors unchanged).

---

## 5. Phase 1 — Control Plane Orchestrator (Mock End-to-End)

**Outcome (historical, not the build):** This phase described a BullMQ worker. That queue is withdrawn. The shipped path is `EvaluationService` posting to `POST /evals/run` and polling status. Callbacks remain a later phase in `src-api/IMPLEMENTATION-PLAN.md`.

### 5.1 Infra deps
- [ ] **1.1** Withdrawn. Do not add BullMQ or Redis for evaluations.
- [ ] **1.2** Withdrawn. Do not add a Redis service for an eval worker.

### 5.2 Orchestrator module
- [ ] **1.3** Withdrawn. Do not build a BullMQ `eval-orchestrator`. Dispatch stays in `EvaluationService`.
- [ ] **1.4** Withdrawn. There is no `scripts/eval-worker.ts`.

### 5.3 Refactor existing eval flow
- [ ] **1.5** Migration `apps/control-plane/src/lib/db/migrations/004-evaluation-status-rename.ts`: `pending → queued`. Update `evaluation.schema.ts` enum to `"queued" | "running" | "completed" | "failed" | "cancelled"`. Update `evaluation.repository.ts` (`updateProgress`, `recordPerModelError`).
- [ ] **1.6** Refactor `EvaluationService.runEvaluation`:
  - Keep credit reservation, status guard, scenario lookup.
  - Build `EvalRunRequest` (validated by `cross-service-contracts`).
  - Call `EvalOrchestratorService.enqueue(...)`; set status `queued`; return.
  - **Delete** the in-process mock execution path (`generateMockResults`, `computeSummary`, etc.) — this responsibility moves to the mock service. The TS service now only orchestrates.
- [ ] **1.7** Internal callback endpoints (token-gated by `INTERNAL_SERVICE_TOKEN`):
  - `POST /api/internal/evaluations/[runId]/status.ts`
  - `POST /api/internal/evaluations/[runId]/result.ts` (idempotent)
  - `POST /api/internal/evaluations/[runId]/trace.ts` (writes are stubs in this phase; persisted in Phase 2)
- [ ] **1.8** Update `POST /api/orgs/:orgId/evaluations/:evaluationId/run` → `202 Accepted { runId }`.

### 5.4 Mock scenarios for Phase 1
- [ ] **1.9** Add scenarios to mock: `success-fast`, `success-slow`, `fail-invalid-payload`, `cancel-while-running`. Each emits realistic timing.
- [ ] **1.10** Per-request scenario override: optional `eval_config.metadata.mock_scenario` field passes through; ignored by real Python.

### 5.5 Tests
- [ ] **1.11** Unit: `EvalOrchestratorService.enqueue` builds a valid `EvalRunRequest`; status callbacks reject regressions.
- [ ] **1.12** Integration: `evaluation.flow.test.ts` boots mock in-process via the test harness, runs the full pipeline, asserts DB end state.
- [ ] **1.13** Update `evaluations.test.ts` assertions: `202` instead of `200`; later poll for `completed`.

### 5.6 Verification
- `npm run dev:full` (web + mock) → create eval → POST run → 202 → DB shows `queued` → mock posts `running` → mock posts `completed` → DB has summary + recommendations from mock → `EvaluationReport` UI renders.
- All vitest suites green.

---

## 6. Phase 2 — Trace Persistence + Realtime SSE

**Outcome:** `TraceEvent`s sent by the mock are persisted in Mongo and streamed to the UI over SSE. Trace and Diff viewers render live.

### 6.1 Modules
- [ ] **2.1** `apps/control-plane/src/lib/modules/trace-metadata/` — collections (`traces`, `traceEvents`), `TraceMetadataService.recordEvent / .getTraceForRun / .queryEvents / .diffTraces`, indexes.
- [ ] **2.2** `apps/control-plane/src/lib/modules/realtime/` — SSE endpoint `GET /api/orgs/:orgId/evaluations/:runId/stream`; `RealtimeEventBus` interface (in-process default; Redis Pub/Sub swap deferred).
- [ ] **2.3** Trace callback handler persists events then publishes to bus.

### 6.2 Mock support
- [ ] **2.4** New mock scenarios: `trace-rich` (tool_call/tool_result pairs), `trace-with-error` (mid-run error event), `trace-nested` (parent_step_id chains).
- [ ] **2.5** Existing scenarios start emitting minimal trace events too, so Phase-1 flows still produce some history.

### 6.3 UI
- [ ] **2.6** `apps/control-plane/src/lib/features/evaluations/ui/trace/` — `TraceViewer`, `TraceTimeline`, `TraceStep`, `DiffViewer` (Svelte 5 runes).
- [ ] **2.7** `EvaluationResultsDashboard.svelte` adds Trace tab; `EvaluationWizard.svelte` Step 5 streams progress.

### 6.4 Verification
- Run an eval against `trace-rich` → step-by-step events appear live in UI → DiffViewer renders expected vs actual on a sample.
- Persistence asserted by re-loading the page after completion: timeline replays from Mongo.

---

## 7. Phase 3 — Metrics Aggregation + Trend UI

**Outcome:** Historical trend dashboards. Driven by mock-emitted metrics until Python lands.

- [ ] **3.1** `apps/control-plane/src/lib/modules/metrics-aggregation/` — collections (`metrics_runs`, `metrics_rollups`), `MetricsAggregationService.recordRun / .queryTrend / .compareRuns / .rankModels / .whatChanged`.
- [ ] **3.2** Result-callback handler invokes `MetricsAggregationService.recordRun` after persisting result.
- [ ] **3.3** Mock posts realistic per-run metrics; new scenarios `trend-improving`, `trend-regressing`, `trend-flaky` to drive UI charts.
- [ ] **3.4** `apps/control-plane/src/lib/features/evaluations/ui/metrics/` — `MetricsDashboard`, `TrendChart`, `HistoricalComparison`, `ModelRankingTable`, `MetricCard`, `ParetoChart`.
- [ ] **3.5** Withdrawn. Do not schedule continuous eval with BullMQ. Drift re-checks already submit a normal `POST /evals/run` from the web app.

**Verify:** Historical only. Do not add a queue to prove this phase.

---

## 8. Phase 4 — Web-Side Hardening

- [ ] **4.1** Token rotation: `INTERNAL_SERVICE_TOKEN` accepts an array of valid values (rotate-in / rotate-out) read from env.
- [ ] **4.2** Structured logs (pino) with `run_id` correlation across web routes + worker + callback handlers.
- [ ] **4.3** Sentry on worker + internal callback routes (env-gated).
- [ ] **4.4** Rate limit on internal callback routes (per `runId`, per IP).
- [ ] **4.5** SSE backpressure: cap concurrent SSE per org; drop oldest on overflow.
- [ ] **4.6** Chaos test: mock exposes `POST /__control__/kill/:run_id` (test-only) — kill mid-run → `StatusMonitor` flips run to `failed` after grace → credits refunded → UI shows error. Add k6 script under `infra/scripts/`.

**Verify:** Chaos scenarios green via mock control endpoints. Logs include `run_id` everywhere. Backpressure verified under k6.

---

## 9. Phase 5 — Real Python Cutover

**Trigger:** The Python service in `apps/execution-plane/` is the process behind `EXECUTION_PLANE_URL`. Routes are `/evals/*`, not `/internal/eval/*`. Callbacks are the later phase in the live plan. They do not block cutover.

- [ ] **5.1** Cross-language fixture suite: every fixture under `test/support/execution-plane/fixtures/` is also consumed by Python's `pytest`. Both must accept the same files.
- [ ] **5.2** `infra/docker-compose.yml`: pin `wisestack/execution-plane:<tag>`; document override in `infra/docker-compose.override.yml.example`.
- [ ] **5.3** Smoke against real service: dev profile flips `EXECUTION_PLANE_URL` to the Docker-Compose Python service; same eval flows green.
- [ ] **5.4** CI matrix: keep mock-driven suite as primary; add nightly job against the Python image.
- [ ] **5.5** Doc: `infra/README.md` explains mock-vs-real switching.

**Verify:** Same eval that worked against the mock works against real Python. CI mock-driven; nightly real.

---

## 10. Mock Service — Detailed Design

### 10.1 Layout

```
mocks/
└── execution-plane/
    ├── package.json                # own deps: tsx, zod (or via root path), pino
    ├── tsconfig.json               # extends root; own outDir
    ├── README.md                   # start/stop, env vars, scenarios
    ├── src/
    │   ├── server.ts               # Node http; createServer, listen, signal handling
    │   ├── routes.ts               # route table; uses cross-service-contracts validators
    │   ├── auth.ts                 # bearer-token check
    │   ├── callback-client.ts      # postStatus / postTrace / postResult
    │   ├── job-registry.ts         # in-memory run_id → { status, abort }
    │   ├── scenarios/
    │   │   ├── index.ts            # registry: name → ScenarioRunner
    │   │   ├── success-fast.ts
    │   │   ├── success-slow.ts
    │   │   ├── trace-rich.ts
    │   │   ├── trace-with-error.ts
    │   │   ├── partial-failure.ts
    │   │   ├── full-failure.ts
    │   │   ├── cancel-while-running.ts
    │   │   ├── trend-improving.ts
    │   │   ├── trend-regressing.ts
    │   │   └── invalid-payload.ts
    │   ├── test-harness.ts         # startMockExecutionPlane({...}) for vitest
    │   └── types.ts                # re-exports from cross-service-contracts
    └── fixtures/
        ├── eval-run-request.success.json
        ├── eval-run-request.with-trace.json
        └── ... (cross-language fixtures, also read by Python pytest)
```

### 10.2 Configuration (env)

| Var | Default | Purpose |
|-----|---------|---------|
| `MOCK_EXECUTION_PLANE_PORT` | `8001` | Listen port. |
| `MOCK_EXECUTION_PLANE_HOST` | `0.0.0.0` | Bind address. |
| `INTERNAL_SERVICE_TOKEN` | `dev-token` (dev only) | Shared bearer; matches Control Plane. |
| `CONTROL_PLANE_CALLBACK_URL` | `http://localhost:4321` | Where to POST status/trace/result. |
| `MOCK_DEFAULT_SCENARIO` | `success-fast` | Used when no per-request override. |
| `MOCK_LOG_LEVEL` | `info` | pino level. |
| `MOCK_CONTROL_ENDPOINTS` | `false` | Enable `/__control__/*` test-only routes. |

### 10.3 Public API (mock)

| Method | Path | Purpose |
|--------|------|---------|
| `POST` | `/internal/eval/run` | Accepts `EvalRunRequest`. Returns `202 { run_id }`. Spawns scenario runner. |
| `POST` | `/internal/eval/cancel` | `{ run_id }` → 200. Cancels in-flight scenario; emits `cancelled` callback. |
| `GET` | `/internal/eval/status/:run_id` | Last-known status (used by `StatusMonitor` poll path). |
| `GET` | `/healthz` | Liveness. |
| `POST` | `/__control__/scenarios/:run_id` | (Test-only) Override scenario for a specific run. |
| `POST` | `/__control__/kill/:run_id` | (Test-only) Kill mid-run for chaos tests. |

### 10.4 Scenario contract

```ts
type ScenarioContext = {
  request: EvalRunRequest;
  callback: CallbackClient;        // postStatus / postTrace / postResult
  abortSignal: AbortSignal;        // wired into job-registry cancel
  clock: Clock;                    // injectable for tests
  logger: Logger;                  // child logger pre-bound with run_id
};

type ScenarioRunner = (ctx: ScenarioContext) => Promise<void>;
```

Scenario selection precedence:
1. Request body: `eval_config.metadata.mock_scenario`.
2. Test-only override via `POST /__control__/scenarios/:run_id`.
3. Env: `MOCK_DEFAULT_SCENARIO`.

### 10.5 Independence requirements (hard rules)

- No imports from `src/` source code (no Mongo, no Redis, no Astro).
- May import zod schemas from `apps/control-plane/src/lib/modules/cross-service-contracts/` via TS path mapping (`@contracts/*`) **only**; this keeps the mock honest about wire format.
- Pure Node + TypeScript; runs under `tsx` (already a root dev-dep). No bundler, no docker required for local dev.
- Single `npm run mock:execution-plane` starts it; `Ctrl-C` / SIGTERM stops it cleanly (drain in-flight scenarios within 5s, then force-abort).
- In-process programmatic API (`startMockExecutionPlane`) for vitest — no port collision in CI by binding `port: 0` and returning the bound URL.

### 10.6 Auth & logging

- Bearer-token check on every `/internal/*` route; reject with `401` on miss/mismatch.
- Outbound callbacks include the same bearer.
- pino logger; every line carries `run_id` and `org_id` (extracted from `agent_config.organization_id`).

### 10.7 Tests

- Unit: each scenario asserts the exact callback sequence (using a fake callback client).
- Round-trip: every `EvalRunRequest` fixture parses; every emitted callback parses (cross-service-contracts).
- Integration (web side): `evaluation.flow.test.ts` boots the mock via `test-harness`, drives the full pipeline, asserts DB end state.

---

## 11. Cross-Cutting Decisions

| Concern | Decision |
|---------|----------|
| Mock vs real toggle | Pure env: `EXECUTION_PLANE_URL`. No code branches in `src/`. |
| Schema source of truth | `contracts/*.schema.json` checked in; both `src/` and `mocks/` derive from it. CI fails on drift. |
| Mock independence | Own `package.json`; runs under `tsx`; outside `src/`; CI guard prevents `src/ → mocks/` imports. |
| CI strategy | Mock-driven suite is primary. Nightly run against real Python image (Phase 5+). |
| Scenario authoring | Treat as fixtures, not product. Keep scenario count small; one scenario = one verifiable behavior. |
| Status monotonicity | Mock respects monotonic transitions; control-plane rejects regressions with 409. |
| Idempotency | `applyResult` idempotent; mock retries are safe. |
| Tenancy | `agent_config.organization_id` is opaque to the mock; surface in logs only. |

---

## 12. Acceptance Criteria

1. Mock service starts and stops cleanly outside `src/`; no Astro / Mongo / Redis dependencies in `mocks/`.
2. After Phase 1: `npm run dev:full` lets a user create + run an evaluation end-to-end with **no** Python service running.
3. After Phase 2: live trace UI is fully driven by mock-emitted events.
4. After Phase 3: trend dashboards are fully driven by mock-emitted metrics.
5. After Phase 5: switching `EXECUTION_PLANE_URL` to real Python yields **identical** UI behavior on the same fixture set.
6. Every phase ends with passing `npm run test:run` and a manual smoke verifying the phase outcome.
7. CI guard rejects any PR that imports from `mocks/` inside `src/`.

---

## 13. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Mock drifts from real Python service | Both consume the same JSON Schemas; cross-language fixture suite gates merges (Phase 5.1). |
| Mock becomes a maintenance burden | Cap scenarios to the test matrix actually in use. Treat as fixtures, not a product. |
| Test flakes from real timers | Inject a `clock` in `ScenarioContext`; tests use fake timers; production mode uses real timers. |
| Mock leaks into prod build | `mocks/` outside `src/`; Astro build excludes it; CI guard checks no import path references `mocks/`. |
| `pending → queued` migration breaks live data | Idempotent migration with rollback path; test on a snapshot before deploy. |
| BullMQ + Redis | Withdrawn. Do not add either for evaluations. |
| Mock auth weaker than prod | Same `INTERNAL_SERVICE_TOKEN` shape; CI test asserts 401 on missing bearer. |

---

## 14. Open Questions (need user input)

1. **Mock runtime:** is `tsx` acceptable, or do you want a compiled `dist/` step (e.g. `tsup`)?
2. **Mock state:** in-memory only (lost on restart) acceptable, or do we need run-history replay?
3. **Phase 0 completeness:** ship with just `success-fast`, or seed all four Phase-1 scenarios up front?
4. **Cutover timing:** when Phase 5 trigger fires, do dev + CI flip simultaneously, or dev first, then CI nightly, then CI primary?
5. **Mock location:** `test/support/execution-plane/` (proposed) or alternative (`tools/`, `dev/`)?
6. **Concurrently dep:** add `concurrently` for `dev:full`, or document a tmux/two-terminal flow instead?

---

## 15. Where to Look Next

- This plan: high-level execution sequence + mock design.
- [`docs/plans/eval-implementation-plan.md`](./eval-implementation-plan.md) — master architectural plan (modules, contracts, sequencing, DoD).
- [`contracts/design.md`](../../contracts/design.md) — schema inventory (canonical wire formats).
- [Local development and operations](../02-architecture/04-infrastructure.md) — current commands and environment setup.
- [Archived local infrastructure proposal](../archive/local-infrastructure-design.md) — the Compose design referenced in this plan.
- [`apps/control-plane/src/lib/modules/cross-service-contracts/design.md`](../../apps/control-plane/src/lib/modules/cross-service-contracts/design.md) — TS contract module.
- [`apps/control-plane/src/lib/modules/eval-orchestrator/design.md`](../../apps/control-plane/src/lib/modules/eval-orchestrator/design.md) — orchestrator module.
