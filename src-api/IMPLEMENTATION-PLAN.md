# Python Execution Plane — Implementation Plan

**Status:** Phase 0 complete (`src-api/services/execution-plane/`).  
**Companion specs:** `python-service-plan/IMPLEMENTATION-PLAN.md`, `python-service-plan/services/execution-plane/design.md`, `python-service-plan/services/sandbox-runtime/design.md`, repo-root `contracts/`.  
**Service docs:** [`services/execution-plane/docs/`](services/execution-plane/docs/README.md)

This document is the **actionable plan for the monorepo Python service**. It supersedes path/route assumptions in older handoff docs where the live web stack has moved ahead.

---

## Repo layout

The handoff package assumed a separate `wisestackai-api` repo. We use a **monorepo folder** instead:

```
wisestackai-web/
├── contracts/                          # canonical JSON Schemas (no mirror needed)
├── mocks/execution-plane/              # TS mock — API + behavior reference
├── src/                                # web control plane (unchanged)
└── src-api/
    ├── IMPLEMENTATION-PLAN.md          # this file
    ├── README.md
    └── services/
        ├── execution-plane/            # FastAPI app (Phase 0 ✅)
        │   ├── app/
        │   ├── tests/
        │   ├── docs/                   # architecture, API, testing, phases
        │   └── scripts/
        └── sandbox-runtime/            # Phase 3
```

**Do not put Python inside `src/`** — that directory is Astro/TypeScript. The web stack enforces mock isolation (`src/` must never import from `mocks/` or `src-api/`).

Split to a separate repo later if Python CI/deploy cadence diverges.

---

## Critical alignment: docs vs current web API

| Topic | `python-service-plan` docs | Current web + mock |
|--------|---------------------------|---------------------|
| Eval routes | `POST /internal/eval/run`, cancel, status | `POST /evals/run`, `GET /evals/{id}/status`, `/results`, `/cancel` |
| Synthesis | Not in original 7 schemas | `POST /synthesis/run`, status/results/cancel |
| Control flow | Callback-first to `/api/internal/evaluations/{id}/*` | **Poll-first** via `EvaluationBackendClient.syncFromBackend()` |
| Payload | `EvalRunRequest` only | Extended with `model_ids`, `runs_per_sample`, `models[]` |
| Contracts | 7 schemas | 10 (+ `golden-synthesis-*`) |

**Rule:** treat **`mocks/execution-plane/` as the API contract of record** for cutover. Implement what the mock exposes today; add Control Plane callbacks when the BullMQ orchestrator lands (web Phase 1 in `tasks/eval-phased-implementation-plan.md`).

Cutover is a pure env flip:

```env
EXECUTION_PLANE_URL=http://localhost:8001
INTERNAL_SERVICE_TOKEN=dev-token
```

---

## Architecture

```
Web src/  ──POST /evals/run, GET /evals/:id/status──►  src-api execution-plane
                                                              │
                                                              ├── (Phase 3) sandbox-runtime
                                                              └── (Phase 5) callbacks ──► Web /api/internal/evaluations/*
```

**Hard rules** (from handoff docs, still apply):

1. **Stateless** — in-memory job registries only; lost runs reconciled by web `StatusMonitor`.
2. **No MongoDB** — persistence via web callbacks (Phase 5) or poll API (Phase 0–4).
3. **No user-facing routes** — only job API + `/healthz` / `/readyz`.
4. **Bearer auth** — `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}` on protected routes.
5. **Validate payloads** — Pydantic models from repo-root `contracts/`.

See [`services/execution-plane/docs/architecture.md`](services/execution-plane/docs/architecture.md) for module map and sequence diagrams.

---

## Phased rollout

### Phase 0 — Scaffold + mock API parity ✅ DONE

**Outcome:** Drop-in replacement for the TS mock on port 8001.

- [x] `src-api/services/execution-plane/` FastAPI scaffold
- [x] Routes: `/evals/*`, `/synthesis/*`, `/healthz`, `/readyz`
- [x] In-memory job registries + mock scenarios
- [x] Pytest suite mirroring `mocks/execution-plane/__tests__/`
- [x] Root scripts: `pnpm execution-plane:py`, `pnpm test:execution-plane:py`
- [x] Service documentation in `services/execution-plane/docs/`
- [ ] CI job for ruff / black / pytest (optional next step)
- [ ] `datamodel-code-generator` → `app/core/schemas_generated.py` + drift check in CI

**Test coverage (Phase 0):**

| Area | Test file | Notes |
|------|-----------|-------|
| Eval API parity | `tests/test_api_evals.py` | Mirrors `mocks/execution-plane/__tests__/server.test.ts` |
| Synthesis API parity | `tests/test_api_synthesis.py` | Mirrors `synthesis.test.ts` |
| Scenario duration | `tests/test_scenarios.py` | Mirrors `duration.test.ts` |
| Payload validation | `tests/test_submit_payload.py` | Eval + synthesis contracts |
| Result generation | `tests/test_result_generator.py` | Multi-model / multi-run shapes |

**Verification:** `pnpm test:execution-plane:py` green; point `EXECUTION_PLANE_URL` at Python service.

---

### Phase 1 — Real eval runtime, mock inference ✅ DONE

**Outcome:** End-to-end `DatasetNormalizer → EvaluationRuntime → EvaluationEngine → ResultAggregator`; inference still mocked.

| Component | File | Responsibility |
|-----------|------|----------------|
| `DatasetNormalizer` | `app/core/dataset_normalizer.py` | Golden dataset + JSON/CSV shapes from web |
| `EvaluationRuntime` | `app/core/evaluation_runtime.py` | Per-record asyncio tasks + semaphore |
| `EvaluationEngine` | `app/core/evaluation_engine.py` | `tool_accuracy`, `completion_rate`, `task_success_rate`; ordered + flexible matching |
| `TraceRecorder` | `app/core/trace_recorder.py` | Buffer events (poll via `/evals/{id}/trace`) |
| `ResultAggregator` | `app/core/result_aggregator.py` | Results matching poll API shape |
| `InferenceClient` | `app/core/inference_client.py` | Mock provider (deterministic by seed) |
| `JobRegistry` | `app/core/job_registry.py` | Cancel + status + trace buffer |

**Routing:** Mock scenarios run only when `eval_config.metadata.mock_scenario` is set. Otherwise the real runtime path is used (production default).

**Tests:**

- [x] `tests/test_dataset_normalizer.py`
- [x] `tests/test_evaluation_engine.py`
- [x] `tests/test_evaluation_runtime.py`
- [x] `tests/test_inference_client.py`
- [x] `tests/test_api_evals.py` — runtime integration (5×3 models, cancel)

**Verification:** `pnpm test:execution-plane:py` green; 5 samples × 3 models completes with real metric shapes; cancel mid-flight works.

---

### Model Trials Phase C — OpenRouter chat ✅ DONE

**Outcome:** `/trials/*` parity with the TS mock, plus live OpenRouter chat when `FEATURE_OPENROUTER_MODEL_MATCHER` and `OPENROUTER_API_KEY` are set.

- [x] `POST /model-matcher/run`, status, results, cancel
- [x] In-memory `TrialJobRegistry` + mock scenarios (`success-fast`, `fail-run`, `partial-fail`, `all-fail`)
- [x] `openrouter_chat.py` + bounded-parallel live runner
- [x] Partial failure: mixed `outputs[].error` → completed; all-fail → failed
- [x] Admin `/admin/jobs/model-matcher`
- [x] Tests: `tests/test_api_trials.py`, `tests/test_openrouter_chat.py`

---

### Phase 2 — Golden synthesis (parallel, ~1 week)

**Outcome:** Real document fetch + DeepEval adapter (lazy import); mock runner remains fallback.

- Validate against `golden-synthesis-*.schema.json`
- Fetch documents from signed URLs (web `file-storage`)
- `DeepEvalSynthesisAdapter` behind `importlib.util.find_spec`
- Credits stay on web side

Port/adapt scratch code from `python-service-plan/services/execution-plane/app/` (fix route prefix to `/synthesis/*`, not `/internal/synthesis/*`).

**Tests to add:** `tests/test_document_chunker.py`, `tests/test_deepeval_synthesis_adapter.py`

---

### Phase 3 — Sandbox runtime (1.5 weeks)

Per `python-service-plan/services/sandbox-runtime/design.md`:

- `sandbox-image/` — NDJSON trace on stdout
- `orchestrator/` — Docker backend, resource limits, reaper
- Wire into `EvaluationRuntime._run_sandboxed`
- `/readyz` fails if Docker socket unreachable

**Security defaults:** `--network=none`, read-only root, tmpfs `/work`, non-root user, `--cap-drop=ALL`.

---

### Phase 4 — Real inference + optional adapters (1.5 weeks)

- Lazy-loaded provider SDKs (OpenAI, Anthropic, Bedrock)
- Retries with backoff on 429/timeouts
- Token cost from `models[].pricing` in submit payload
- Optional DeepEval / TruLens / LangSmith adapters

---

### Phase 5 — Callbacks + orchestrator integration (when web Phase 1 lands)

Add `ControlPlaneClient` posting to:

- `POST /api/internal/evaluations/{runId}/status`
- `POST /api/internal/evaluations/{runId}/trace`
- `POST /api/internal/evaluations/{runId}/result`

Run **both** poll API and callbacks during transition; deprecate poll when orchestrator owns state.

---

### Phase 6 — Production hardening (1 week)

- JSON structlog with `run_id`, `org_id`
- Prometheus `/metrics`
- gunicorn + uvicorn workers
- Multi-stage Docker, non-root, SBOM/trivy in CI
- K8s manifests + runbook

---

## Sequencing

```
Phase 0 ✅ Scaffold + mock API parity
    │
    ├── Phase 1 ✅ Real eval runtime (mock LLM)
    ├── Phase 2: Golden synthesis
    │
    └── Phase 3: Sandbox
              │
              ▼
         Phase 4: Real inference
              │
              ▼
         Phase 5: Callbacks (when web orchestrator ready)
              │
              ▼
         Phase 6: Prod hardening
```

**Critical path for product value:** 0 → 1 → 4 → 6 (~4–5 weeks). Synthesis (Phase 2) can run in parallel with eval runtime.

Phases 3 and 4 can parallelise once Phase 1 lands.

Full phase detail: [`services/execution-plane/docs/phases.md`](services/execution-plane/docs/phases.md)

---

## Best-practice choices

| Decision | Recommendation |
|----------|----------------|
| Package manager | **uv** or Poetry; venv at `services/execution-plane/.venv` |
| App structure | FastAPI routers + `core/` service layer; thin handlers |
| Settings | `pydantic-settings`; prefix `EXEC_`; also read unprefixed `INTERNAL_SERVICE_TOKEN`, `MOCK_*` for dev parity |
| Auth | Middleware or Depends; constant-time token compare (`hmac.compare_digest`) |
| Background work | `asyncio.create_task` + registry; not `BackgroundTasks` for long jobs |
| HTTP client | `httpx.AsyncClient` + tenacity for callbacks |
| Schema drift | Generate from repo-root `contracts/`; CI drift check via `scripts/check-schemas-regen.sh` |
| Testing | pytest + httpx `ASGITransport`; mock Docker backend for sandbox unit tests |
| Deployment | Stateless horizontal scale; sandbox needs Docker socket or dedicated nodes |

---

## Contract sync (monorepo)

- **Canonical source:** repo-root `contracts/*.schema.json`
- **Regenerate:** `src-api/services/execution-plane/scripts/generate-schemas.sh`
- **CI:** checksum match + regen drift + cross-language fixtures (future)
- **Web side:** `src/lib/modules/cross-service-contracts/` (zod)

No separate `contracts/` mirror inside `src-api/`.

---

## Monorepo CI sketch

```yaml
# .github/workflows/python-api.yml
jobs:
  python:
    defaults:
      run:
        working-directory: src-api/services/execution-plane
    steps:
      - run: bash scripts/check-schemas-regen.sh   # when schemas_generated.py exists
      - run: ruff check .
      - run: black --check .
      - run: pytest
      - run: docker build -t execution-plane .
```

Keep `pnpm check:isolation` — `src/` must never import from `src-api/`.

---

## Open decisions

1. **Folder name:** `src-api/` vs `services/` at repo root — current choice is `src-api/`.
2. **Route namespace:** implement `/evals/*` and `/synthesis/*` now; `/internal/eval/*` only if/when orchestrator requires it.
3. **Job queue:** **HTTP dispatch** (matches current web). Skip BullMQ-in-Python unless needed later.
4. **Sandbox in prod:** Docker socket for staging; K8s Jobs or dedicated sandbox hosts for production.

---

## Dev commands

```bash
# Install
cd src-api/services/execution-plane
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# Run (from repo root)
pnpm execution-plane:py
pnpm test:execution-plane:py

# Cutover from TS mock
# .env: EXECUTION_PLANE_URL=http://localhost:8001
```

---

## Related docs

| Document | Purpose |
|----------|---------|
| `src-api/README.md` | Quick start |
| `services/execution-plane/README.md` | Route table + env vars |
| `services/execution-plane/docs/` | Architecture, API, testing, phases |
| `python-service-plan/IMPLEMENTATION-PLAN.md` | Original cross-project phased plan |
| `python-service-plan/services/execution-plane/design.md` | Class & method inventory |
| `python-service-plan/services/sandbox-runtime/design.md` | Sandbox spec |
| `python-service-plan/contracts/design.md` | Schema → Pydantic mapping |
| `tasks/eval-phased-implementation-plan.md` | Web-side mock-first plan |

---

## Definition of done (per phase)

1. Checkboxes for the phase are complete.
2. New tests cover new code paths (`pytest`) — see [`docs/testing.md`](services/execution-plane/docs/testing.md).
3. Manual smoke: web eval + synthesis flows green against Python service.
4. Deviations documented in this file or companion design docs.
5. CI gates green when wired.
