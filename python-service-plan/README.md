# WiseStackAI — Python Service Handoff Package

This folder is a **self-contained handoff package** for the Python team. The Python services live in a **separate project repository**; this folder is generated inside the web repo as a planning artifact and is meant to be **copied wholesale** into the Python project as the starting `docs/` and contract scaffold.

> **Origin:** generated from the master plan in `wisestackai-web/tasks/eval-implementation-plan.md` (web repo) on **2026-05-07**, derived from the requirements in `docs/scratch/eval-requirements.md` (web repo) §3 (Execution Plane) and §4 (Sandbox Runtime).

---

## What's in here

```
python-service-plan/
├── README.md                          # this file
├── IMPLEMENTATION-PLAN.md             # phased build plan for the Python project
├── contracts/                         # SHARED contracts (mirror of wisestackai-web/contracts/)
│   ├── README.md                      # banner: how/when to sync
│   └── design.md                      # Python perspective on each schema (Pydantic bindings)
└── services/
    ├── execution-plane/
    │   └── design.md                  # FastAPI service spec (class & method inventory)
    └── sandbox-runtime/
        └── design.md                  # Docker sandbox spec (class & method inventory)
```

## How to copy this into the Python project

The Python project is its own repo. Suggested layout once copied:

```
<wisestackai-api>/
├── README.md
├── docs/
│   ├── IMPLEMENTATION-PLAN.md         ← from python-service-plan/IMPLEMENTATION-PLAN.md
│   ├── execution-plane.design.md      ← from python-service-plan/services/execution-plane/design.md
│   └── sandbox-runtime.design.md      ← from python-service-plan/services/sandbox-runtime/design.md
├── contracts/                         ← from python-service-plan/contracts/ (full directory)
├── services/
│   ├── execution-plane/                ← code goes here, scaffolded per design.md
│   └── sandbox-runtime/                ← code goes here, scaffolded per design.md
└── pyproject.toml
```

Or, if the Python project prefers a flat layout, drop `services/execution-plane/` at the repo root and similarly for `sandbox-runtime/`. The design docs are layout-agnostic — they describe the *internal* package layout, not the external repo layout.

## What this package depends on

Two things from the web project, neither of which is code:

1. **The shared contracts.** The seven JSON Schemas in `wisestackai-web/contracts/*.schema.json` are the **canonical source**. The Python project keeps a mirror under `contracts/`. The `contracts/README.md` here describes the sync workflow.
2. **The Control Plane HTTP surface.** The Python services call back to the web app at:
   - `POST /api/internal/evaluations/{run_id}/status`
   - `POST /api/internal/evaluations/{run_id}/trace`
   - `POST /api/internal/evaluations/{run_id}/result`

   These routes are owned by the web project. Both sides validate payloads against the shared contracts.

## What this package does NOT contain

- **No application code.** Only design docs and (mirrored) JSON Schemas.
- **No web/Astro/Svelte code.** Anything that runs in the browser or in Node lives in the web repo and is intentionally excluded.
- **No MongoDB code.** The Python services never read or write to MongoDB; persistence flows through the Control Plane callbacks.

## Reading order for new contributors

1. `IMPLEMENTATION-PLAN.md` — phases and what to build first.
2. `contracts/README.md` — the wire format you must accept and produce.
3. `services/execution-plane/design.md` — the FastAPI service.
4. `services/sandbox-runtime/design.md` — the Docker sandbox.

## Sync policy

- **Schemas** (`contracts/*.schema.json`): **canonical source = web repo.** Python mirrors. CI on both sides verifies they match. See `contracts/README.md`.
- **Design docs** (`*.design.md`): owned by whichever side is the consumer. Python team owns `services/execution-plane/design.md` and `services/sandbox-runtime/design.md` once copied; the web repo's copy is informational.
- **HTTP route shapes** (`/api/internal/evaluations/...`): owned by the web project. Changes proposed via PR to the shared contracts; Python regenerates Pydantic models.

## Open questions for the Python team

- Job queue subscription model: do you consume BullMQ from Redis directly (`bullmq-py` or similar), or accept HTTP dispatch from the web's eval-worker? The current plan assumes **HTTP dispatch** (simpler, no BullMQ-Python coupling).
- Sandbox runtime in production: stay on Docker socket, move to K8s Jobs, or use Firecracker / gVisor? `IMPLEMENTATION-PLAN.md` Phase 4 lists this as a Phase-2 decision.
- Provider SDKs: include all (OpenAI, Anthropic, Bedrock, Cohere, Together, etc.) or lazy-load by `importlib.util.find_spec`? Recommend lazy-load to keep cold start small.
