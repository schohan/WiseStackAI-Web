# Phased Roadmap

This document expands the phase summaries in [`../../IMPLEMENTATION-PLAN.md`](../../IMPLEMENTATION-PLAN.md) with concrete deliverables and verification gates.

```
Phase 0 ✅ Mock API parity
    │
    ├── Phase 1: Real eval runtime (mock LLM)
    ├── Phase 2: Golden synthesis (DeepEval)
    │
    └── Phase 3: Sandbox runtime
              │
              ▼
         Phase 4: Real inference
              │
              ▼
         Phase 5: Control plane callbacks
              │
              ▼
         Phase 6: Production hardening
```

---

## Phase 0 — Scaffold + mock API parity ✅

**Goal:** Drop-in replacement for `mocks/execution-plane/` on port 8001.

### Deliverables

- [x] FastAPI app at `src-api/services/execution-plane/`
- [x] Routes: `/evals/*`, `/synthesis/*`, `/model-matcher/*`, `/healthz`, `/readyz`
- [x] In-memory registries with cancel support
- [x] Mock scenarios and synthesis runner
- [x] Pydantic validation aligned with repo `contracts/`
- [x] Pytest suite mirroring TS mock tests
- [x] Root scripts: `pnpm execution-plane:py`, `pnpm test:execution-plane:py`
- [x] Service documentation in `docs/`

### Optional follow-ups

- [ ] CI workflow (ruff, black, pytest)
- [ ] `schemas_generated.py` via `datamodel-code-generator` + drift check

### Verification gate

```bash
pnpm test:execution-plane:py   # all green
# Manual: EXECUTION_PLANE_URL=http://localhost:8001 — web eval + synthesis flows
```

---

## Phase 1 — Real eval runtime, mock inference ✅

**Goal:** Replace default eval execution with a real pipeline; inference remains deterministic mock.

### Deliverables

- [x] `DatasetNormalizer`, `EvaluationRuntime`, `EvaluationEngine`, `TraceRecorder`, `ResultAggregator`, `MockInferenceClient`
- [x] Runtime routing when `mock_scenario` is absent
- [x] `GET /evals/{job_id}/trace` for buffered trace events
- [x] Unit + integration tests

### Verification gate

```bash
pnpm test:execution-plane:py
# 5 samples × 3 models completes with tool_accuracy / completion_rate / task_success_rate
```

---

## Phase 2 — Golden synthesis (~1 week)

**Goal:** Real document fetch + DeepEval adapter; mock runner as fallback.

### New modules

| Module | Source | Notes |
|--------|--------|-------|
| `document_chunker.py` | Port from `python-service-plan/` | Chunk fetched documents |
| `base_synthesis_adapter.py` | Port | Adapter interface |
| `deepeval_synthesis_adapter.py` | Port | Lazy import via `importlib.util.find_spec` |

### Behavior

- Validate against `golden-synthesis-*.schema.json`
- Fetch documents from signed URLs (web file-storage)
- Credits remain on web side only

### Tests

- `tests/test_document_chunker.py`
- `tests/test_deepeval_synthesis_adapter.py` (skip if DeepEval not installed)
- HTTP mocks for document download

### Verification gate

- `from_documents` mode with real PDF/text produces draft goldens
- Web synthesis intake flow green against Python service

---

## Phase 3 — Sandbox runtime (1.5 weeks)

**Goal:** Execute agent/tool evaluations in isolated containers.

Per `python-service-plan/services/sandbox-runtime/design.md`:

- `sandbox-image/` — NDJSON trace on stdout
- `orchestrator/` — Docker backend, resource limits, reaper
- Wire into `EvaluationRuntime._run_sandboxed`
- `/readyz` fails if Docker socket unreachable

**Security defaults:** `--network=none`, read-only root, tmpfs `/work`, non-root user, `--cap-drop=ALL`.

### Tests

- Mock Docker backend for unit tests
- Integration test with real Docker (optional CI job)

---

## Phase 4 — Real inference + optional adapters (1.5 weeks)

- Lazy-loaded SDKs: OpenAI, Anthropic, Bedrock
- Retries with backoff on 429/timeouts
- Token cost from `models[].pricing` in submit payload
- Optional DeepEval / TruLens / LangSmith adapters under `app/adapters/`

### Verification gate

- End-to-end eval against staging provider keys
- Cost metadata populated in results

---

## Phase 5 — Callbacks + orchestrator integration

**Prerequisite:** Web Phase 1 orchestrator (`tasks/eval-phased-implementation-plan.md`).

Add `ControlPlaneClient` posting to:

- `POST /api/internal/evaluations/{runId}/status`
- `POST /api/internal/evaluations/{runId}/trace`
- `POST /api/internal/evaluations/{runId}/result`

Run poll API and callbacks in parallel during transition.

---

## Phase 6 — Production hardening (1 week)

- JSON structlog with `run_id`, `org_id`
- Prometheus `/metrics`
- gunicorn + uvicorn workers
- Multi-stage Docker, non-root, SBOM/trivy in CI
- K8s manifests + runbook

---

## Critical path

**Product value:** Phase 0 → 1 → 4 → 6 (~4–5 weeks)

**Parallel tracks:** Phase 2 (synthesis) alongside Phase 1; Phase 3 (sandbox) after Phase 1.
