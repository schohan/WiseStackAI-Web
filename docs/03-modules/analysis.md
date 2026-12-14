# Module: Analysis

## Purpose

Side-by-side comparison of 2 to 10 registry models on performance, cost, compliance and latency, computed from registry data on each request.

## What it does

`AnalysisService.compareModels(modelIds, projectId?, planning?)` returns the models and four dimensions:

- **Performance**: the models' `leaderboardScores`, normalized per score key so the best model gets 100. Missing values are `null`.
- **Cost**: input and output pricing with per-request, monthly and annual projections. The scenario is an inline one (`inlineScenario`), or the effective workload profile of the project or org (`workloadProfile.scenario`: `low`, `base` or `high`). With neither, it falls back to fixed daily token volumes (`COST_VOLUME_LEVELS`).
- **Compliance**: HIPAA, GDPR, SOC 2 and data residency from the model record.
- **Latency**: P50, P95, P99 from the model record.

With a `projectId`, the project's matched models are merged into the list. The route rejects more than 10 ids; after the merge the service silently keeps the first 10.

Results are not stored and no audit entry is written.

The API is live, and agents can call it as the `compare_models` tool (`lib/agent-access/catalog.ts`). The UI is orphaned: `/app/compare` (`pages/app/compare.astro`) only redirects to `/app/projects`, and `components/analysis/CompareView.svelte` (with `ComparisonTable.svelte`) is mounted by no page. Model comparison in the product happens in [Quick Compare](../features/quick-compare.md) instead.

## Access

`requireAuth`, then `resolveTenantContext`, then `requirePermission(..., "model.browse")`.

## Data

Reads the model registry (models and providers), projects and workload profiles. Owns no collection.

## Routes

| Method | Route | Permission |
| --- | --- | --- |
| POST | `/api/orgs/[orgId]/analysis/compare` (`pages/api/orgs/[orgId]/analysis/compare.ts`) | `model.browse` |

Body: `modelIds` (2–10 ids), optional `projectId`, `workloadProfile`, `inlineScenario`. Errors: `VALIDATION_ERROR` (400), `INTERNAL_ERROR` (500).

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/analysis/analysis.service.ts` | Comparison and dimension computations |
| `lib/modules/analysis/analysis.schema.ts` | Result types, `COST_VOLUME_LEVELS`, `AnalysisValidationError` |
| `lib/features/finops/workflows/portfolio/workload-profile.service.ts` | Effective workload profile |
| `lib/features/finops/workflows/portfolio/cost-projection.ts` | Cost projection |
| `components/analysis/` | Orphaned compare UI |

## Not built

- A page that mounts the compare UI (or removal of the orphaned components).
- Region-specific cost or latency.
- Export of comparison results.
