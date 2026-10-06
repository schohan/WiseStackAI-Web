# WiseStackAI Python API (`src-api`)

Python services for the WiseStackAI platform, living in the web monorepo for atomic contract sync.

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

Shared JSON Schemas live at the repo root in `contracts/` (canonical source).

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
