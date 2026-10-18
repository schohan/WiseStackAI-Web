# Feature folders

Start here when the work is a product capability (model ingestion, evaluations, billing) rather than a platform module (auth, RBAC, audit).

A feature is one capability you can explain in one sentence. A workflow is one operator task inside that feature. A feature is **moved** only when its domain code lives under `src/lib/features/<feature>/` and this dossier matches that tree. Until then the dossier, if it exists, is a map onto the current `src/lib/modules/` folders.

Copy [`_template/`](_template/) when you add a feature. Fill every file from the code you are documenting. Keep the headings.

## Layers

| Layer | What it is | Where it lives |
| --- | --- | --- |
| Platform | Auth, RBAC, audit, org/team/membership/invite, system config, middleware, db | `src/lib/modules/<module>/` and `src/lib/db/` |
| Feature | A product capability | `docs/features/<feature>/` and, once moved, `src/lib/features/<feature>/` |
| Workflow | One operator task inside that feature | `docs/features/<feature>/workflows/<workflow>/spec.md` and `src/lib/features/<feature>/workflows/<workflow>/` |

Astro routes stay in `src/pages/`. Svelte components stay in `src/components/`. Numbered migrations stay in `src/lib/db/migrations/`. A route file parses the request, checks access, and calls the workflow.

## Dossier

| File | What it answers |
| --- | --- |
| `README.md` | Purpose, non-goals, workflow table, neighbors |
| `access.md` | Who can run the feature, and the check that enforces it |
| `schema.md` | Collections this feature writes, and collections it only reads |
| `config.md` | Env vars, flags, `systemConfig` keys |
| `ops.md` | Trigger, schedule, cancel, where failures land |
| `workflows/<name>/spec.md` | Trigger, actor, steps, invariants, API, code map |

Update the spec in the same change as the code.

## Move rules

- Move one feature at a time.
- Move a whole existing folder. Keep filenames.
- Change import path strings only. Do not change function bodies, assertions, route handlers, component markup, or migration logic.
- Do not leave a re-export at the old path.

## Adoption queue

| Order | Feature | Status | Code today |
| --- | --- | --- | --- |
| 1 | [Model ingestion](model-ingestion/README.md) | Moved | `src/lib/features/model-ingestion/` (staged promote still in `src/lib/modules/model-registry/`) |
| 2 | Model registry catalog | Not started | `src/lib/modules/model-registry/` |
| 3 | Model scoring | Not started | `src/lib/modules/model-scoring/` |
| 4 | Model matcher | Not started | `src/lib/modules/model-matcher/` |
| 5 | Model collections | Not started | `src/lib/modules/model-collections/` |
| 6 | Evaluations | Not started | `src/lib/modules/evaluations/` |
| 7 | Golden datasets and golden synthesis | Not started | `src/lib/modules/golden-datasets/`, `src/lib/modules/golden-synthesis/` |
| 8 | Drift | Not started | `src/lib/modules/drift/` |
| 9 | FinOps | Not started | `src/lib/modules/finops/` |
| 10 | Billing | Not started | `src/lib/modules/billing/` |

Each later feature is its own change: write the dossier, then move folders that are already one module. Staged promote moves with the model registry catalog only if those files can move without logic edits.
