# Python Execution Plane — Implementation Plan

**Status:** Launch items in this file are implemented. Production still needs the real env values from `.env.production.example` and a live-provider smoke from the runbook.  
**Service docs:** [`services/execution-plane/docs/`](services/execution-plane/docs/README.md) and [`docs/`](docs/README.md).  
**Contracts:** repo-root `contracts/`.

The Python Execution Plane is maintained in this repository under `src-api/services/execution-plane/`.

---

## Repo layout

```
wisestackai-web/
├── contracts/                          # canonical JSON Schemas
├── mocks/execution-plane/              # TS mock — same HTTP routes
├── src/                                # web control plane
└── src-api/services/execution-plane/   # FastAPI app
```

Do not put Python inside `src/`. The web stack must not import `mocks/` or `src-api/`.

---

## What the web app calls

| Job | Submit | Poll |
|-----|--------|------|
| Evaluation | `POST /evals/run` | `GET /evals/{id}/status`, `/results`, `/trace` |
| Synthesis | `POST /synthesis/run` | `GET /synthesis/{id}/status`, `/results` |
| Model Matcher | `POST /model-matcher/run` | `GET /model-matcher/{id}/status`, `/results` |

Cancel is `POST /{family}/{id}/cancel`. Auth is `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}`.

Cutover is the web env:

```env
EXECUTION_PLANE_URL=http://localhost:8001
INTERNAL_SERVICE_TOKEN=dev-token
```

Leave `MOCK_DEFAULT_SCENARIO` unset in production. When it is set, evaluation clicks send `metadata.mock_scenario` and never reach the live runtime.

---

## Architecture

```
Web src/  ── POST */run, GET */status|results ──►  execution-plane
                                                         │
                                                         ├── JobStore (Postgres in production)
                                                         ├── ProviderInferenceClient (live chat)
                                                         └── ControlPlaneClient (when EXEC_CONTROL_PLANE_URL is set)
                                                                    │
                                                                    ▼
                                                         Web /api/internal/evaluations/*
```

Rules that are in force:

1. **Durable jobs.** `JobStore` persists the job and per-unit checkpoints. A restart resumes non-terminal work. SQLite is the local default. Production uses Postgres (`postgresql+asyncpg://...`). One uvicorn process is the launch shape. More than one process requires Postgres, because claim uses `FOR UPDATE SKIP LOCKED` there.
2. **No product MongoDB.** Organization id is an opaque string. Credits, audit, and the documents the UI reads stay in the web app.
3. **No user-facing routes.** Job API, admin job inspection, `/healthz`, `/readyz`.
4. **Bearer auth** with `hmac.compare_digest`.
5. **Validate payloads** with the Pydantic models in `app/core/schemas.py`, kept in step with `contracts/`.
6. **Live secrets.** `EXEC_JOB_SEAL_KEY` is required when inference, synthesis, or Model Matcher live mode is on. `api_key` fields are sealed at rest and stripped after the job reaches a terminal status.
7. **Poll is the contract today.** Callbacks are an additional push. They do not replace the poll API until the web app reads them.

`/readyz` fails when the job database does not answer. `/healthz` only reports that the process is up.

---

## Done

### Phase 0 — Mock API parity

Routes for evals, synthesis, model matcher, health, and admin. Pytest covers the mock scenarios.

### Phase 1 — Eval runtime

`DatasetNormalizer` → `EvaluationRuntime` → `EvaluationEngine` → `ResultAggregator`. Mock inference is the default (`EXEC_INFERENCE_MODE=mock`). `metadata.mock_scenario` still selects a named scenario.

### Model Matcher live chat

`POST /model-matcher/run` calls provider chat when the feature flag is on and a key is available (service key or `api_key` on the model). Partial model failure completes the job. All-fail marks it failed.

### Durable jobs and live chat (in the working tree)

- `app/core/job_store.py` — jobs, checkpoints, leases, heartbeat, resume on startup.
- `app/core/job_launch.py` — schedule and resume eval, synthesis, and model matcher.
- `ProviderInferenceClient` — OpenRouter, Anthropic `/messages`, and OpenAI-compatible `/chat/completions`. Retries on 429 and 5xx, up to `EXEC_UNIT_MAX_ATTEMPTS`.
- `synthesis_live_runner.py` — fetches `download_url` (PDF via `pypdf`, otherwise text) and asks the chat client for draft rows when `EXEC_SYNTHESIS_MODE=live`.
- `app/core/secrets.py` — seals `api_key` before it is written.

---

## Remaining for production

### Launch

- [x] `/readyz` returns 503 when the job store is missing or `ping()` fails.
- [x] Web clients read `error` from a flat body or from FastAPI `detail`. A missing evaluation (`404` + `not_found`) fails the run and refunds credits. A missing synthesis job fails the Mongo job. Model Matcher already treats HTTP 404 as a failed trial.
- [x] CI: `.github/workflows/python-api.yml` runs ruff, black, and pytest.
- [x] Production config template: `.env.production.example` (`EXEC_JOB_DATABASE_URL=postgresql+asyncpg://...`, `EXEC_JOB_SEAL_KEY`, live modes, Model Matcher flag, `EXEC_CONTROL_PLANE_URL`). Leave `MOCK_DEFAULT_SCENARIO` unset on the web process. Real secret values stay out of git.
- [x] Automated smoke: `tests/test_launch_smoke.py` finishes an eval, a `from_documents` synthesis, and a Model Matcher trial, and `/metrics` counts each family. Resume after a committed unit is `tests/test_durable_jobs.py`. A live-provider smoke is the operator step in `docs/runbook.md`.

The image is `src-api/services/execution-plane/Dockerfile` (non-root, one uvicorn process). It does not load a `.env` file. Pass the variables in as container env. Do not mount the SQLite file as the production database.

### Control-plane callbacks

Poll stays. When `EXEC_CONTROL_PLANE_URL` is set, `ControlPlaneClient` also posts:

- `POST /api/internal/evaluations/{runId}/status`
- `POST /api/internal/evaluations/{runId}/trace`
- `POST /api/internal/evaluations/{runId}/result`

Auth is `INTERNAL_SERVICE_TOKEN`. A repeated result post does not insert a second set of rows. A `completed` status post does not mark the Mongo run completed before the result rows exist. Callback failures are logged and retried. They do not fail the job. Empty URL disables the posts.

### Hardening after the first deploy

- [x] Prometheus `GET /metrics` (runs started, runs finished by status, run duration). Unauthenticated. Do not expose it publicly.
- [x] Runbook: `services/execution-plane/docs/runbook.md` (drain, stuck run, bad release).
- [x] A second process does not take a live lease: `tests/test_durable_jobs.py::test_second_worker_does_not_take_a_live_lease`. Stay on one replica until that test has been run against the production Postgres URL. Postgres claims also use `FOR UPDATE SKIP LOCKED`. SQLite must not run more than one process.

---

## Withdrawn

These are not part of this service:

- Sandbox containers and a sandbox runtime image
- BullMQ or any queue inside the web app or this process
- DeepEval, TruLens, and LangSmith adapters
- Bedrock SDKs

Provider calls go through the chat HTTP client already in `inference_client.py`.

---

## Sequencing

```
Phase 0 ✅ mock API
    │
Phase 1 ✅ eval runtime + durable jobs + live chat
    │
Launch ✅ readyz, lost-job handling, CI, env template, mock smoke
    │
Callbacks ✅ web routes + ControlPlaneClient (poll still on)
    │
Metrics ✅  runbook ✅  second process only after the Postgres lease test
```

---

## Dev commands

```bash
cd src-api/services/execution-plane
python3 -m venv .venv && source .venv/bin/activate
pip install -e ".[dev]"

# from the repo root
pnpm bg:py
pnpm test:bg:py
```

Copy `.env.example` to `.env` in the service directory for local uvicorn. `pnpm bg:py` binds `0.0.0.0:8001` itself.

---

## Definition of done

1. The launch checkboxes above are complete.
2. `pnpm test:bg:py` is green, including `tests/test_durable_jobs.py`.
3. A restart mid-run resumes from the last committed unit, and a missing job fails the matching web document.
4. This file matches the code. Older handoff plans do not add scope back.
