# WiseStackAI Python API (`src-api`)

The Python Execution Plane runs evaluations, golden synthesis, and Model Matcher jobs. Its build and runtime files live in `services/execution-plane/`, which can be packaged and deployed independently of the Astro application.

## Layout

```
src-api/
└── services/
    └── execution-plane/     # FastAPI — eval runs, golden synthesis, model trials
        ├── app/
        ├── tests/
        ├── scripts/
        └── pyproject.toml
```

The canonical shared JSON Schemas live in [`contracts/`](../contracts/). The schema generation script uses them when updating Python bindings. The service build and runtime use the checked-in Python models.

## Build and deploy

See the [Deployment Guide](../DeploymentGuide.md) for database provisioning, required production configuration, and optional control-plane bootstrap.

Use `src-api/services/execution-plane/` as the Docker build context. From that directory:

```bash
docker build -t wisestack-execution-plane .
docker run --rm --env-file .env.production -p 8001:8001 wisestack-execution-plane
```

Create `.env.production` from [the production example](services/execution-plane/.env.production.example) and set the MongoDB URI including the execution database name, job seal key, and service token for your environment. Use the same service token in the Astro app and set its `EXECUTION_PLANE_URL` to the deployed service URL. Check `/readyz` before routing traffic. See the [runbook](services/execution-plane/docs/runbook.md) for deployment checks and recovery.

## Getting started

```bash
pnpm bg:py     # from repo root; requires src-api/services/execution-plane/.venv
# or
cd src-api/services/execution-plane && pip install -e ".[dev]" && uvicorn app.main:app --port 8001
```

## Cutover from the TS mock

Set in `.env`:

```env
EXECUTION_PLANE_URL=http://localhost:8001
```

The web stack talks to whichever service is listening on that URL. Keep `mocks/execution-plane/` for Vitest until Python parity is fully verified.

## Docs

Maintainer guide (flows, API, architecture): **[docs/](docs/README.md)**.

- **[docs/architecture.md](docs/architecture.md)** — why the process is split this way, and which runner actually executes
- **[docs/user-flows.md](docs/user-flows.md)** — evaluation, synthesis, and Model Matcher from the web service into this process
- **[docs/api-reference.md](docs/api-reference.md)** — routes, bodies, status codes
- **[docs/maintaining.md](docs/maintaining.md)** — run, test, change a contract
- **[docs/drift-jobs.md](docs/drift-jobs.md)** — drift job configuration and the eval re-run loop
- **[IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md)** — phased build plan
- **[services/execution-plane/docs/](services/execution-plane/docs/README.md)** — testing checklist and phase notes (older; prefer `docs/` when they disagree)
- [`services/execution-plane/README.md`](services/execution-plane/README.md) — service quick start
