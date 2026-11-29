# Feature folders

For a workflow-level overview, see the [application feature inventory](../application-features.md).

Start here when the work is a product capability (model ingestion, benchmarks, billing) rather than a platform module (auth, RBAC, audit).

A feature is one capability you can explain in one sentence. A workflow is one operator task inside that feature. A feature is **moved** only when its domain code lives under `apps/control-plane/src/lib/features/<feature>/` and this dossier matches that tree. Until then the dossier, if it exists, is a map onto the current `apps/control-plane/src/lib/modules/` folders.

Copy [`_template/`](_template/) when you add a feature. Fill every file from the code you are documenting. Keep the headings.

## Layers

| Layer | What it is | Where it lives |
| --- | --- | --- |
| Platform | Auth, RBAC, audit, org/team/membership/invite, system config, middleware, db | `apps/control-plane/src/lib/modules/<module>/` and `apps/control-plane/src/lib/db/` |
| Feature | A product capability | `docs/features/<feature>/` and, once moved, `apps/control-plane/src/lib/features/<feature>/` |
| Workflow | One operator task inside that feature | `docs/features/<feature>/workflows/<workflow>/spec.md` and `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/` |

Astro routes stay in `apps/control-plane/src/pages/`. Svelte components stay in `apps/control-plane/src/components/`. Numbered migrations stay in `apps/control-plane/src/lib/db/migrations/`. A route file parses the request, checks access, and calls the workflow.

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
| 1 | [Model ingestion](model-ingestion/README.md) | Moved | `apps/control-plane/src/lib/features/model-ingestion/` |
| 2 | [Model registry](model-registry/README.md) | Moved | `apps/control-plane/src/lib/features/model-registry/workflows/catalog/` |
| 3 | [Model scoring](model-scoring/README.md) | Moved | `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/` |
| 4 | [Quick Compare](quick-compare/README.md) | Moved | `apps/control-plane/src/lib/features/quick-compare/workflows/quick-compare/` |
| 5 | [Model collections](model-collections/README.md) | Moved | `apps/control-plane/src/lib/features/model-collections/workflows/collections/` |
| 6 | [Benchmarks](benchmarks/README.md) | Moved | `apps/control-plane/src/lib/features/benchmarks/workflows/runs/` |
| 7 | [Golden datasets](golden-datasets/README.md), [golden synthesis](golden-synthesis/README.md) | Moved | `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/`, `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/` |
| 8 | [Drift](drift/README.md) | Moved | `apps/control-plane/src/lib/features/drift/workflows/watch/` |
| 9 | [FinOps](finops/README.md) | Moved | `apps/control-plane/src/lib/features/finops/workflows/portfolio/` |
| 10 | [Billing](billing/README.md) | Moved | `apps/control-plane/src/lib/features/billing/workflows/accounts/` |
| 11 | [Spend](spend/README.md) | Moved | `apps/control-plane/src/lib/features/spend/` |

The queue above is moved. Each feature was a whole existing module folder. Staged promote stayed inside the model registry folder. Platform modules stay in `apps/control-plane/src/lib/modules/`.
