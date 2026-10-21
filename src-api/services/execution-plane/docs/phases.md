# Phased Roadmap

Detail for [`../../IMPLEMENTATION-PLAN.md`](../../IMPLEMENTATION-PLAN.md).

```
Phase 0 ✅ Mock API parity
    │
Phase 1 ✅ Eval runtime, durable jobs, live chat
    │
Launch: Postgres, live modes, readiness, lost-job handling
    │
Callbacks to the web control plane (poll stays)
    │
Metrics and a second process
```

Sandbox containers, BullMQ, DeepEval, TruLens, LangSmith, and Bedrock SDKs are withdrawn.

---

## Phase 0 — Scaffold + mock API parity ✅

Drop-in routes for `mocks/execution-plane/` on port 8001: `/evals/*`, `/synthesis/*`, `/model-matcher/*`, `/healthz`, `/readyz`, `/admin/jobs/*`.

```bash
pnpm test:bg:py
```

---

## Phase 1 — Runtime, durability, live chat ✅

- Eval pipeline: `DatasetNormalizer`, `EvaluationRuntime`, `EvaluationEngine`, `TraceRecorder`, `ResultAggregator`.
- Mock inference when `EXEC_INFERENCE_MODE=mock` (the default). Named mock scenarios only when the request sets `metadata.mock_scenario`.
- `JobStore` with checkpoints, leases, sealed `api_key` fields, and resume on startup.
- `ProviderInferenceClient` for OpenRouter, Anthropic messages, and OpenAI-compatible chat.
- Live synthesis fetches documents and generates drafts when `EXEC_SYNTHESIS_MODE=live`.
- Model Matcher live chat when the feature flag is on and a key is present.

---

## Launch

- [x] `/readyz` checks the job database.
- [x] Web clients unwrap FastAPI `detail.error`. Missing evals refund. Missing synthesis jobs fail.
- [x] CI workflow: ruff, black, pytest.
- [ ] Production uses Postgres, `EXEC_JOB_SEAL_KEY`, and live modes. The web process does not set `MOCK_DEFAULT_SCENARIO`.
- [ ] Smoke: eval, document synthesis, and a model trial survive a process restart.

---

## Callbacks ✅

`ControlPlaneClient` posts to the web routes when `EXEC_CONTROL_PLANE_URL` is set:

- `POST /api/internal/evaluations/{runId}/status`
- `POST /api/internal/evaluations/{runId}/trace`
- `POST /api/internal/evaluations/{runId}/result`

Bearer token matches `INTERNAL_SERVICE_TOKEN`. Result posts are idempotent on `run_id`. The poll API stays up. An empty URL disables the posts.

---

## After the first deploy ✅

- `GET /metrics` renders Prometheus text.
- Runbook: [`runbook.md`](./runbook.md).
- A second process only after `test_second_worker_does_not_take_a_live_lease` passes against production Postgres.
