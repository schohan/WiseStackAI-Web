# WiseStackAI — Evaluation pipeline (Control Plane vs Execution Plane)

This document summarizes how **custom evaluations** and **golden synthesis jobs** cross the boundary between the **web monolith** (this repository) and the **Python services** (separate repository, `wisestackai-api`). It complements [02-containers.md](./02-containers.md) (C4 L2), the evaluation module context in [`docs/03-modules/evaluation/module-context.md`](../03-modules/evaluation/module-context.md), and [`docs/03-modules/golden-synthesis/module-context.md`](../03-modules/golden-synthesis/module-context.md).

**Authoritative build plan:** [`src-api/IMPLEMENTATION-PLAN.md`](../../src-api/IMPLEMENTATION-PLAN.md).

The execution plane lives in this repo at `src-api/services/execution-plane/`. The web app submits a job and polls. Jobs survive a restart in the execution-plane database. Control-plane callbacks remain a later phase in that plan. BullMQ, sandbox containers, DeepEval, TruLens, LangSmith, and Bedrock SDKs are withdrawn. The sections below that describe a separate repo, a queue, or `/internal/eval/run` are historical.

**Canonical contracts:** [`contracts/README.md`](../../contracts/README.md) — JSON Schemas for payloads that cross service boundaries (eval run + golden synthesis); mirrored and validated on both sides.

---

## 1. Logical architecture

```
Browser
  │
  ▼
Astro SSR + API routes  ◄────────  SSE gateway (live trace / status)     ◄── this repo (Control Plane)
  │  (Control Plane)                  ▲
  ├── Evaluation domain service       │  trace events, status updates
  ├── Eval orchestrator (BullMQ)      │
  ├── Trace metadata / metrics (planned) │
  └── Job queue (BullMQ + Redis)      │
        │                             │
        │  HTTP POST                   │  HTTP POST callbacks
        │  /internal/eval/run          │  /api/internal/evaluations/...
        ▼                             │
  ╔════════════════════════════════════════════════╗
  ║  Execution Plane (Python / FastAPI)          ║   ◄── separate project
  ║  Sandbox Runtime (Docker)                    ║      (wisestackai-api)
  ╚════════════════════════════════════════════════╝
```

---

## 2. Hard rules

| Rule | Meaning |
| --- | --- |
| No browser → Python | The frontend never calls Execution Plane URLs. Only Astro server routes and the worker do. |
| No inline execution in Control Plane | The Astro API process does not run model inference or sandbox tool loops for evaluations; it **orchestrates** and **persists** via callbacks. |
| No MongoDB in Python | Execution Plane and Sandbox do not write product data stores. Final results and status updates arrive through Control Plane endpoints. |
| Contracts are law | Every cross-boundary payload validates against the shared JSON Schemas in `contracts/`. |

Authentication between Control Plane and Execution Plane uses a shared **`INTERNAL_SERVICE_TOKEN`** (bearer) on internal routes only.

---

## 3. Request lifecycle (summary)

1. User triggers a run → Control Plane validates tenancy/credits, builds an **`EvalRunRequest`**, enqueues a BullMQ job, returns **202 Accepted** with a **`runId`**.
2. Worker dequeues → POSTs to Execution Plane **`POST /internal/eval/run`**.
3. Execution Plane runs the scenario (eventually: real inference + sandbox); emits **`ExecutionStatusUpdate`**, batched **`TraceEvent`**s, and final **`EvaluationResult`** to Control Plane callback URLs.
4. Control Plane updates MongoDB, publishes to the realtime bus (SSE) where implemented, and drives UI state.

Statuses (target model): `queued` → `running` → `completed` | `failed` | `cancelled`. Existing `pending` data migrates to `queued` per migration plan in the web implementation tasks.

---

## 3b. Synthesis job lifecycle

Golden synthesis uses the same Control Plane / Execution Plane split. The browser never calls Python. Detail: [`docs/00-product/golden-synthesis.md`](../00-product/golden-synthesis.md).

1. Engineer starts a job from `/app/datasets` (from documents or from contexts) → Control Plane validates tenancy, feature flag, and payload; writes `goldenSynthesisJobs`; POSTs **`GoldenSynthesisRequest`** to Execution Plane **`POST /synthesis/run`** (202).
2. Execution Plane parses (documents) and generates draft goldens; status: `queued` → `parsing` → `generating` → **`ready_for_review`** (terminal success; not `completed`).
3. Control Plane polls **`GET /synthesis/{job_id}/status`** then **`/results`**, stores `draftSamples`, computes `creditsCharged`.
4. Engineer reviews/edits drafts and **commits** → credits deducted, golden dataset created, job `committed`. Or **cancel** → both planes `cancelled`.

Contracts: `contracts/golden-synthesis-request.schema.json`, `golden-synthesis-status.schema.json`, `golden-synthesis-result.schema.json`.

Superadmin inspects jobs on **Platform Ops** `/app/admin/ops#synthesis` (persisted) vs `#execution-plane` (in-memory). See [`docs/00-product/platform-ops.md`](../00-product/platform-ops.md).

---

## 4. Local development and testing

- **Mock Execution Plane:** [`mocks/execution-plane/`](../../mocks/execution-plane/) — same schemas and auth as production; enables web development without Python. Toggle is **`EXECUTION_PLANE_URL`** only (no `src/` branches on mock vs real).
- **Isolation:** CI ensures `src/` never imports from `mocks/` (`scripts/check-mock-isolation.ts`).

---

## 5. Related documents

| Topic | Location |
| --- | --- |
| Container diagram (Redis, worker, external Execution Plane) | [02-containers.md](./02-containers.md) |
| Module routes and invariants | [evaluation/module-context.md](../03-modules/evaluation/module-context.md), [golden-synthesis/module-context.md](../03-modules/golden-synthesis/module-context.md) |
| Golden synthesis product spec | [golden-synthesis.md](../00-product/golden-synthesis.md) |
| Platform Ops | [platform-ops.md](../00-product/platform-ops.md) |
| LLM-oriented system overview | [00-llm-context/system-summary.md](../00-llm-context/system-summary.md) |
