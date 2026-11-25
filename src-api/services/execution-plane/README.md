# Execution Plane (Python / FastAPI)

Drop-in replacement for `mocks/execution-plane/` on the same HTTP surface.

## Routes

| Method | Path | Auth |
|--------|------|------|
| GET | `/healthz` | none |
| GET | `/readyz` | none |
| GET | `/metrics` | none |
| POST | `/evals/run` | Bearer |
| GET | `/evals/{job_id}/status` | Bearer |
| GET | `/evals/{job_id}/results` | Bearer |
| POST | `/evals/{job_id}/cancel` | Bearer |
| GET | `/evals/{job_id}/trace` | Bearer |
| POST | `/model-matcher/run` | Bearer |
| GET | `/model-matcher/{job_id}/status` | Bearer |
| GET | `/model-matcher/{job_id}/results` | Bearer |
| POST | `/model-matcher/{job_id}/cancel` | Bearer |
| POST | `/synthesis/run` | Bearer |
| GET | `/synthesis/{job_id}/status` | Bearer |
| GET | `/synthesis/{job_id}/results` | Bearer |
| POST | `/synthesis/{job_id}/cancel` | Bearer |

## Quick start

Start MongoDB locally (for example, run `./scripts/mongostart` from the repo root) or
set `EXEC_JOB_DATABASE_URL` to a reachable MongoDB URI with a dedicated database name.

```bash
cd src-api/services/execution-plane
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
uvicorn app.main:app --host 0.0.0.0 --port 8001 --reload
```

From the repo root:

```bash
pnpm bg:py
```

Point the web app at the Python service:

```env
EXECUTION_PLANE_URL=http://localhost:8001
INTERNAL_SERVICE_TOKEN=dev-token
```

## Tests

Tests create and drop isolated databases on the local MongoDB server. Set
`EXEC_TEST_MONGO_URL` to use a separate test server.

```bash
cd src-api/services/execution-plane
pytest
```

## Environment

| Variable | Default | Notes |
|----------|---------|-------|
| `INTERNAL_SERVICE_TOKEN` | `dev-token` | Also reads `EXEC_INTERNAL_SERVICE_TOKEN` |
| `MOCK_DEFAULT_SCENARIO` | `success-realistic` | Also reads `EXEC_DEFAULT_SCENARIO` |
| `MOCK_EXECUTION_PLANE_PORT` | `8001` | Also reads `EXEC_PORT` |
| `EXEC_JOB_DATABASE_URL` | `mongodb://localhost:27017/execution_plane` | MongoDB URI with database name. |
| `EXEC_MAX_CONCURRENT_RECORDS_PER_RUN` | `8` | Per-run record concurrency |
| `FEATURE_OPENROUTER_MODEL_MATCHER` | off | Also `EXEC_FEATURE_OPENROUTER_MODEL_MATCHER`. Live Model Matcher chat when true and API key set. `FEATURE_OPENROUTER_TRIALS` and `EXEC_FEATURE_OPENROUTER_TRIALS` are still read as fallbacks. |
| `OPENROUTER_API_KEY` | — | Also `EXEC_OPENROUTER_API_KEY`. Required for live Model Matcher runs. |
| `OPENROUTER_CHAT_URL` | OpenRouter chat/completions | Also `EXEC_OPENROUTER_CHAT_URL`. |

## Phase 0 scope

Mock-compatible eval, synthesis, and Model Matcher job APIs. The default eval path is the runtime. Live provider chat is `EXEC_INFERENCE_MODE=live`, `EXEC_SYNTHESIS_MODE=live`, and the Model Matcher flag. Jobs persist in `JobStore`. See [`../../IMPLEMENTATION-PLAN.md`](../../IMPLEMENTATION-PLAN.md).

## Documentation

Maintainer guide: [`../../docs/README.md`](../../docs/README.md) (architecture, user flows, API, how to change the service).

Service-local notes:

- **[docs/README.md](docs/README.md)** — index for the pages below
- **[docs/testing.md](docs/testing.md)** — test suite and mock parity
- **[docs/phases.md](docs/phases.md)** — phased roadmap detail

See also [`../../IMPLEMENTATION-PLAN.md`](../../IMPLEMENTATION-PLAN.md) for the monorepo build plan.
