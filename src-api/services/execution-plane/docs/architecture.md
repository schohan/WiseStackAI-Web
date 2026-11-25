# Architecture

## System context

The WiseStackAI platform splits **control plane** (web app in `src/`) from **execution plane** (this service in `src-api/services/execution-plane/`). The web app orchestrates user workflows, persists product state in MongoDB, and dispatches work to the execution plane over HTTP. The execution plane accepts jobs, stores them in its own database, runs them in background asyncio tasks, and exposes poll-based status/results endpoints.

```
┌─────────────────────────────────────────────────────────────────┐
│  Web Control Plane (Astro / TypeScript — src/)                  │
│  • EvaluationBackendClient / SynthesisBackendClient / ModelMatcherBackendClient             │
│  • Billing, RBAC, datasets, workspaces                          │
└───────────────────────────┬─────────────────────────────────────┘
                            │ HTTP (Bearer INTERNAL_SERVICE_TOKEN)
                            │ POST /evals/run, GET /evals/:id/status
                            │ POST /synthesis/run, GET /synthesis/:id/*
                            │ POST /model-matcher/run, GET /model-matcher/:id/*
                            ▼
┌─────────────────────────────────────────────────────────────────┐
│  Execution Plane (FastAPI — src-api/services/execution-plane/)  │
│  JobStore + registries                                          │
│  Eval runtime (mock unless EXEC_INFERENCE_MODE=live)            │
│  Synthesis fetches documents when EXEC_SYNTHESIS_MODE=live      │
│  Model Matcher chat when the flag and a key are set             │
└───────────────────────────┬─────────────────────────────────────┘
                            │ live chat HTTP
                            ▼
                     Model providers
```

**Contract of record:** `mocks/execution-plane/` defines the HTTP API the web stack expects today. The Python service mirrors those routes—not the older `/internal/eval/*` paths from early design docs.

## Design constraints

These rules apply across all phases:

1. **Durable jobs** — `JobStore` persists jobs and checkpoints. One uvicorn process at launch. MongoDB uses atomic claims and leases for recovery.
2. **No product MongoDB** — The execution plane never touches the application database. It has its own job database.
3. **No user-facing routes** — Only internal job APIs plus health probes.
4. **Bearer auth** — Protected routes require `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}` with constant-time comparison.
5. **Schema validation** — Inbound payloads validated against repo-root `contracts/*.schema.json` (hand-maintained Pydantic models in Phase 0; generated models planned).

## Application structure

```
app/
├── main.py                 # FastAPI factory, lifespan, router registration
├── config.py               # pydantic-settings (EXEC_* + unprefixed fallbacks)
├── auth.py                 # Bearer token validation
├── api/
│   ├── health.py           # /healthz, /readyz
│   ├── evals.py            # /evals/* job API
│   ├── synthesis.py        # /synthesis/* job API
│   ├── model_matcher.py    # /model-matcher/* job API
│   └── admin.py            # /admin/jobs/*
└── core/
    ├── schemas.py          # Pydantic models mirroring contracts/
    ├── submit_payload.py   # Eval submit validation (base + extended fields)
    ├── synthesis_submit_payload.py
    ├── job_registry.py     # In-memory eval jobs + cancel
    ├── synthesis_job_registry.py
    ├── model_matcher_job_registry.py
    ├── model_matcher_submit_payload.py
    ├── model_matcher_runner.py     # Mock Model Matcher scenarios
    ├── model_matcher_live_runner.py
    ├── openrouter_chat.py  # OpenRouter chat/completions
    ├── result_generator.py # Phase 0 mock eval results
    ├── evaluation_runtime.py # Phase 1 orchestrator
    ├── dataset_normalizer.py
    ├── evaluation_engine.py
    ├── inference_client.py
    ├── trace_recorder.py
    ├── result_aggregator.py
    ├── synthesis_runner.py # Phase 0 mock synthesis
    └── scenarios/          # Named mock eval runners (success-fast, fail-run, …)
```

### Request lifecycle — eval job

```mermaid
sequenceDiagram
    participant Web as Web Control Plane
    participant API as evals.py
    participant Val as submit_payload
    participant Reg as JobRegistry
    participant Scn as Scenario runner

    Web->>API: POST /evals/run (Bearer)
    API->>Val: parse_eval_submit_payload
    Val-->>API: EvalSubmitPayload
    API->>Reg: register(run_id, queued)
    API->>Scn: asyncio.create_task(scenario)
    API-->>Web: 202 { job_id, status: queued }

    loop Poll
        Web->>API: GET /evals/{id}/status
        API->>Reg: get(run_id)
        API-->>Web: { status, progress, … }
    end

    Scn->>Reg: set_status(running → completed, results)
    Web->>API: GET /evals/{id}/results
    API-->>Web: { summary, results }
```

1. **Submit** — Handler parses JSON, validates contract.
2. **Route** — If `eval_config.metadata.mock_scenario` is set, run Phase 0 mock scenario. Otherwise run `EvaluationRuntime` (Phase 1 default).
3. **Register** — `JobRegistry` stores a `JobEntry` with `abort_event` for cooperative cancel.
4. **Background task** — Runtime normalizes dataset, runs inference per (sample × model × run), scores metrics, aggregates results.
5. **Poll** — Web reads status until terminal state, then fetches results (409 if not ready). Trace events available at `/evals/{id}/trace`.

### Request lifecycle — synthesis job

Similar flow via `synthesis.py` → `parse_synthesis_submit_payload` → `SynthesisJobRegistry` → `run_mock_synthesis`. Terminal success status is `ready_for_review` (not `completed`).

Supported modes:

- `from_contexts` — Uses inline context strings from the request.
- `from_documents` — Mock mode uses placeholder text from document metadata. `EXEC_SYNTHESIS_MODE=live` fetches `download_url` and generates drafts with the chat client.

### Request lifecycle — Model Matcher job

`model_matcher.py` → `parse_model_matcher_submit_payload` → `ModelMatcherJobRegistry`. If `metadata.mock_scenario` is set, or OpenRouter is not enabled, `run_mock_model_matcher`. Otherwise `run_live_model_matcher` (OpenRouter chat, concurrency 4). Mixed per-model errors complete the job; all-fail marks `failed`.

## Configuration

Settings load from environment with `EXEC_` prefix, plus unprefixed aliases for dev parity with the TS mock:

| Variable | Default | Purpose |
|----------|---------|---------|
| `INTERNAL_SERVICE_TOKEN` / `EXEC_INTERNAL_SERVICE_TOKEN` | `dev-token` | Bearer token for protected routes |
| `MOCK_DEFAULT_SCENARIO` / `EXEC_DEFAULT_SCENARIO` | `success-realistic` | Default eval mock scenario |
| `MOCK_EXECUTION_PLANE_PORT` / `EXEC_PORT` | `8001` | Listen port |
| `EXEC_LOG_LEVEL` | `INFO` | structlog level |
| `EXEC_LOG_SINK` | `stdout` | `stdout`, rotating `file`, or `splunk` HEC |
| `EXEC_LOG_MAX_BYTES` / `EXEC_LOG_BACKUP_COUNT` | `10MB` / 10 | File cap (`10mb`, `1GB`, or a byte count) and how many completed files to keep |
| `FEATURE_OPENROUTER_MODEL_MATCHER` / `EXEC_FEATURE_OPENROUTER_MODEL_MATCHER` | off | Enable live Model Matcher chat. `FEATURE_OPENROUTER_TRIALS` and `EXEC_FEATURE_OPENROUTER_TRIALS` are fallbacks. |
| `OPENROUTER_API_KEY` / `EXEC_OPENROUTER_API_KEY` | — | Required for live Model Matcher runs |
| `OPENROUTER_CHAT_URL` / `EXEC_OPENROUTER_CHAT_URL` | OpenRouter chat/completions | Chat endpoint |

## Cutover from TS mock

Set in the web app `.env`:

```env
EXECUTION_PLANE_URL=http://localhost:8001
INTERNAL_SERVICE_TOKEN=dev-token
```

Run the Python service (`pnpm execution-plane:py`) instead of the Node mock. No web code changes required when API parity holds.

## Future phases (summary)

See [Phased Roadmap](./phases.md) for full detail. High-level additions:

| Phase | Adds |
|-------|------|
| 1 | Eval runtime, job database, live chat (done) |
| Launch | MongoDB, live modes, readiness, lost-job handling |
| Callbacks | `POST /api/internal/evaluations/{runId}/status`, `/trace`, `/result` |
| After deploy | Metrics, runbook, then a second process |

Sandbox containers, BullMQ, DeepEval, TruLens, LangSmith, and Bedrock SDKs are withdrawn. See [`../../IMPLEMENTATION-PLAN.md`](../../IMPLEMENTATION-PLAN.md).
