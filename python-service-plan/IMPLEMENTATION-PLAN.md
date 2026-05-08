# Python Services — Implementation Plan

**Scope:** Build the **Execution Plane** (FastAPI) and **Sandbox Runtime** (Docker) defined in §3 and §4 of the requirements doc.

**Companion specs:**
- `services/execution-plane/design.md` — FastAPI service (classes, methods, file layout, deployment).
- `services/sandbox-runtime/design.md` — Docker sandbox (image + orchestrator).
- `contracts/design.md` — shared wire formats; this is your input/output contract with the web/control-plane side.

**What you depend on (web side, NOT in this package):**
- `wisestackai-web/contracts/*.schema.json` — canonical JSON Schemas (we mirror them under `contracts/`).
- The Control Plane callback HTTP API (`POST /api/internal/evaluations/{run_id}/{status,trace,result}`).

**What you OWN (this project):**
- The Python execution-plane FastAPI service.
- The sandbox runtime image + orchestrator.
- Pydantic models generated from the shared JSON Schemas.

---

## Architectural Recap

```
┌─────────────────────────────────────────────────────────────────┐
│ Control Plane (TypeScript / Astro)   ◄── owned by web repo      │
│   POST /api/internal/evaluations/:runId/status                  │
│   POST /api/internal/evaluations/:runId/trace                   │
│   POST /api/internal/evaluations/:runId/result                  │
└────────────┬─────────────────────────────────────────▲──────────┘
             │ POST /internal/eval/run                 │ callbacks
             │ (EvalRunRequest)                         │
             ▼                                          │
┌─────────────────────────────────────────────────────────────────┐
│ Execution Plane (FastAPI)            ◄── THIS PROJECT           │
│   DatasetNormalizer                                             │
│   EvaluationRuntime                                             │
│   TraceRecorder                                                 │
│   EvaluationEngine (tool_accuracy / completion_rate / TSR)      │
│   InferenceClient (OpenAI / Anthropic / Bedrock / ...)          │
│   ResultAggregator                                              │
│   Framework Adapters (DeepEval / TruLens / LangSmith — opt.)    │
└────────────┬─────────────────────────────────────────────────────┘
             │ docker run --rm --network=none ...
             ▼
┌─────────────────────────────────────────────────────────────────┐
│ Sandbox Runtime (Docker)             ◄── THIS PROJECT           │
│   wisestack/sandbox:<tag>                                       │
│   entrypoint.py + harness/ (TraceStreamer, ToolLoader, etc.)    │
└─────────────────────────────────────────────────────────────────┘
```

---

## Hard Rules

1. **Stateless.** No process-level state survives a restart. In-memory `JobRegistry` is rebuilt from in-flight HTTP work; lost runs are reconciled by the Control Plane's status monitor.
2. **No DB writes.** This project never connects to MongoDB. All persistence happens via Control Plane callbacks.
3. **No user-facing routes.** Only `/internal/*` and `/healthz` / `/readyz`. The web project is the **only** allowed caller, authenticated by `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}`.
4. **All payloads validated** by Pydantic models generated from the JSON Schemas in `contracts/`. Reject bad input with HTTP 422.
5. **Cancellation is cooperative and idempotent.**

---

## Phased Rollout

Each phase ends with something runnable + testable. Phase 1 unblocks every other phase.

### Phase 1 — Contracts + FastAPI scaffold (1 week)

**Outcome:** A FastAPI service that accepts a valid `EvalRunRequest`, returns 202, and posts a `completed` callback with mock results.

- [ ] **1.1** Pull `contracts/*.schema.json` from the web repo's `wisestackai-web/contracts/` (manual copy or git-subtree). Place under `contracts/`.
- [ ] **1.2** Add `datamodel-code-generator` to dev deps. Run it to produce `services/execution-plane/app/core/schemas.py` from `contracts/*.schema.json`. Commit.
- [ ] **1.3** Scaffold `services/execution-plane/` per `design.md` File Layout. Minimum needed for Phase 1: `app/main.py`, `app/api/eval.py`, `app/api/health.py`, `app/config.py`, `app/clients/control_plane_client.py`.
- [ ] **1.4** Implement `POST /internal/eval/run` returning `202 Accepted`; runs a background task that posts `running` → `completed` to the Control Plane with mock metrics.
- [ ] **1.5** Implement `GET /healthz` and `GET /readyz`.
- [ ] **1.6** `Dockerfile` (multi-stage, `python:3.12-slim` runtime, non-root user).
- [ ] **1.7** `pyproject.toml` deps: `fastapi`, `uvicorn[standard]`, `pydantic`, `pydantic-settings`, `httpx`, `structlog`. Dev: `pytest`, `pytest-asyncio`, `ruff`, `black`, `datamodel-code-generator`.
- [ ] **1.8** Pytest harness with shared JSON fixtures (cross-checked against the web side).

**Verification:**
- `pytest` green on contract round-trips and the route handlers.
- `docker run wisestack/execution-plane:dev` + a curl POST to `/internal/eval/run` ends with the web app receiving a `completed` callback. Use a local mock control plane (`uvicorn tests.fakes.fake_control_plane:app`) for offline tests.

---

### Phase 2 — Real Evaluation Runtime (mock inference, real metrics) (1.5 weeks)

**Outcome:** End-to-end `DatasetNormalizer → EvaluationRuntime → EvaluationEngine → ResultAggregator` runs, but inference is still mocked. Per-record results carry real metrics, real latency/cost numbers (mocked), and the Control Plane sees `tool_accuracy / completion_rate / task_success_rate`.

- [ ] **2.1** `app/core/dataset_normalizer.py` — accept the existing `GoldenDataset` shape from the web repo, plus generic JSON list and CSV list-of-rows. Output a canonical `NormalizedDataset`.
- [ ] **2.2** `app/core/evaluation_engine.py` — implement `_match_ordered`, `_match_flexible`. `_match_dag` returns NotImplemented stub.
- [ ] **2.3** `app/core/trace_recorder.py` — buffer events, batch flush every `trace_batch_size` or `trace_flush_interval_s`. Calls `ControlPlaneClient.post_trace_events`.
- [ ] **2.4** `app/core/evaluation_runtime.py` — orchestrator class. Per-record asyncio.Task with `Semaphore(max_concurrent_records_per_run)` backpressure.
- [ ] **2.5** `app/core/inference_client.py` — mock implementation that returns deterministic fake outputs based on `seed` + `record_id`. Phase 5 swaps in real provider calls.
- [ ] **2.6** `app/core/result_aggregator.py` — builds `EvaluationResult` payload conforming to `evaluation-result.schema.json`.
- [ ] **2.7** `app/core/job_registry.py` — `JobRegistry.register/get_status/cancel`.
- [ ] **2.8** `POST /internal/eval/cancel` and `GET /internal/eval/status/{run_id}` wired to `JobRegistry`.

**Verification:**
- Synthetic dataset of 5 records × 3 mocked models → end-to-end run posts trace events progressively and a final result envelope.
- `pytest` covers ordered + flexible matching, runtime cancellation, status-update ordering, idempotent result posting.
- All payloads round-trip through the generated Pydantic models with no manual dict munging.

---

### Phase 3 — Sandbox Runtime (1.5 weeks)

**Outcome:** The Execution Plane spawns ephemeral Docker containers per agent task; the sandbox streams trace events back; containers are destroyed at end of run; no leaks.

- [ ] **3.1** `services/sandbox-runtime/sandbox-image/Dockerfile` — multi-stage, `python:3.12-slim`, non-root user `10001`, `/work` tmpfs, dropped capabilities.
- [ ] **3.2** `sandbox-image/entrypoint.py` — read `SandboxSpawnRequest` from stdin, run agent, emit `TraceEvent`s on stdout (newline-delimited JSON).
- [ ] **3.3** `sandbox-image/harness/`: `trace_streamer.py`, `tool_loader.py`, `agent_runner.py` (Protocol), `deterministic.py`.
- [ ] **3.4** `orchestrator/sandbox_manager.py`, `tool_injector.py`, `resource_limiter.py`, `docker_backend.py`. (`kubernetes_backend.py` is a stub here.)
- [ ] **3.5** `app/sandbox/sandbox_client.py` (in execution-plane) — wraps `SandboxManager` for use by `EvaluationRuntime._run_sandboxed`.
- [ ] **3.6** Reaper job: `cleanup_leaked(max_age_s)` invoked on a timer, removes orphaned `wisestack-sandbox-*` containers.
- [ ] **3.7** Built-in mock tools (`echo_tool`, `sleep_tool`, `fail_tool`) for tests + the agent harness adapter for "custom" agents (no LLM SDK dependency).

**Verification:**
- Spawn a sandbox with the `custom` runner that calls `echo_tool` 3× and `sleep_tool` 1× → stdout shows 4 `tool_call` + 4 `tool_result` events in order → container exits 0 → no leaked containers afterwards.
- ResourceLimiter rejects `--memory > 8GB` without an override flag.
- `entrypoint.py` non-zero exit on bad spawn payload; final `error` `TraceEvent` is emitted.

---

### Phase 4 — Real Inference + Provider Adapters (1.5 weeks)

**Outcome:** Real provider API calls replace mock inference. Cost + latency are computed from real responses. DeepEval optional metrics work when the library is installed.

- [ ] **4.1** `InferenceClient._dispatch_openai`, `_dispatch_anthropic`, `_dispatch_bedrock`, `_dispatch_local` — each lazy-imports its SDK.
- [ ] **4.2** Per-call cost estimator (token in × input price + token out × output price) using the model registry data passed in `EvalRunRequest.agent_config`.
- [ ] **4.3** Retry policy: timeout, rate_limit, malformed_output → up to `max_retries` from `EvalRunRequest.eval_config`. Exponential backoff with jitter.
- [ ] **4.4** Output normalization layer (per requirements §8.2): enforce JSON Schema on tool call args / agent outputs when a schema is present in the spawn request.
- [ ] **4.5** `adapters/deepeval_adapter.py` — wrap DeepEval's `faithfulness`, `answer_relevancy`, `contextual_recall` (if importable; else no-op).
- [ ] **4.6** `adapters/trulens_adapter.py` and `adapters/langsmith_adapter.py` — stubs with clear "install to enable" markers.
- [ ] **4.7** Caching layer (per requirements §8.4): in-process LRU keyed by `hash(prompt + model_name + temperature + seed)`. Optional. Off by default.

**Verification:**
- Run against `gpt-4o-mini` + `claude-3-5-haiku` against a 5-record dataset → real results with non-zero cost and realistic latency.
- Retry test: simulate 429 → adapter retries up to N times → eventually succeeds or surfaces structured error.
- DeepEval adapter is auto-disabled when `deepeval` is not installed; tests pass either way.

---

### Phase 5 — Production Hardening (1 week)

**Outcome:** Observability, security, and ops readiness.

- [ ] **5.1** `structlog` JSON output everywhere; every log line includes `run_id` + `org_id`.
- [ ] **5.2** Prometheus `/metrics` endpoint (counters: runs_started, runs_completed, runs_failed, sandbox_spawned, sandbox_killed; histograms: run_duration, sandbox_lifetime).
- [ ] **5.3** Sentry integration (env-gated) for unhandled exceptions.
- [ ] **5.4** OpenTelemetry tracing on inbound `/internal/eval/run` and outbound HTTP/sandbox calls. Optional.
- [ ] **5.5** Container security: SBOM via `syft`, vuln scan via `trivy`, signed images via `cosign`. CI gates.
- [ ] **5.6** `gunicorn` + `uvicorn` worker production config.
- [ ] **5.7** K8s manifests (`Deployment`, `Service`, `HPA`, `NetworkPolicy`, `PodSecurityPolicy`) with PSS-restricted profile.
- [ ] **5.8** Runbook in `docs/runbook.md`: how to drain, how to investigate a stuck run, how to roll a bad release.

**Verification:**
- Chaos test: kill the execution-plane pod mid-run → restart → Control Plane's `StatusMonitor` flips the run to `failed` after grace period; credits refunded.
- Vuln scan in CI fails on critical CVEs.
- HPA scales replicas under synthetic load (k6 driving 50 concurrent `/internal/eval/run` calls).

---

## Sequencing

```
Phase 1 (Contracts + scaffold)
    │
    ▼
Phase 2 (Runtime + engine, mock inference)
    │
    ├──► Phase 3 (Sandbox)
    │
    └──► Phase 4 (Real inference)
              │
              ▼
         Phase 5 (Hardening)
```

Phases 3 and 4 can parallelise once Phase 2 lands. Critical path: **1 → 2 → 4 → 5** (≈ 5 weeks).

---

## Cross-Service Concerns (Reminders)

| Concern | Decision |
|---------|----------|
| Auth | `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}` on every inbound and outbound HTTP call. |
| Tenancy | `EvalRunRequest.agent_config.organization_id` is opaque to this service; surface in logs only. |
| Idempotency | `run_id` is canonical. `post_result` is idempotent on the Control Plane side; this service may safely retry. |
| Observability | Structured JSON logs with `run_id`. Prometheus + Sentry + OTel optional but recommended. |
| Failure modes | On any unhandled exception in `EvaluationRuntime.run` → POST `failed` status to Control Plane → return 200 from background task (or noop, since 202 already returned). |
| Scaling | Stateless; horizontally scale by replica count. Sandbox runtime scale = number of Docker hosts (or K8s nodes with the sandbox image). |

---

## Definition of Done (per phase)

A phase is done when:

1. All checkboxes above are checked.
2. New tests cover the new code paths (`pytest`).
3. The integration test suite (a small dockerized full-stack harness running the web app + this service + a sandbox container) passes for the phase's verification scenarios.
4. The companion `design.md` reflects any deviations introduced during implementation.
5. CI gates: `pytest`, `ruff`, `black --check`, `mypy --strict` all green; container image builds and passes `trivy` vuln scan.

---

## Where to Look Next

1. `contracts/README.md` — sync rules for the shared schemas.
2. `contracts/design.md` — every wire format and its Pydantic mapping.
3. `services/execution-plane/design.md` — the full class & method inventory.
4. `services/sandbox-runtime/design.md` — image + orchestrator inventory.
