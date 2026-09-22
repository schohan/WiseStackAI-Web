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
pnpm execution-plane:py     # from repo root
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

- **[IMPLEMENTATION-PLAN.md](IMPLEMENTATION-PLAN.md)** — phased build plan (monorepo-specific, kept current)
- **[services/execution-plane/docs/](services/execution-plane/docs/README.md)** — architecture, API, testing, phases
- [`../python-service-plan/IMPLEMENTATION-PLAN.md`](../python-service-plan/IMPLEMENTATION-PLAN.md) — original cross-project handoff plan
- [`services/execution-plane/README.md`](services/execution-plane/README.md) — service quick start
