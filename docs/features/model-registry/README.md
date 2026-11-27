# Feature: Model registry

## Purpose

Holds the global provider and model catalog: the live inference list tenants browse, and the staged rows a superadmin promotes into that list.

## Non-goals

- Pulling provider APIs into staging is model ingestion (source management and job management).
- `scoring` on an inference model is written by model scoring.
- Named team lists of models are model collections.
- Compare-for-a-workspace analysis stays in the analysis module.

## Admin navigation

Open Model Registry at `/app/admin/registry` to review staged models, manage published inference models, adjust scoring, or manage Sources. The legacy `/app/admin/providers` page redirects to `/app/admin/registry?tab=sources`. Registry refresh schedules are managed under Jobs at `/app/admin/jobs`.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Catalog | Authenticated user browses, or a superadmin creates or updates a provider or live model | `providers` and `inferenceModels` reflect the live catalog | `apps/control-plane/src/lib/features/model-registry/workflows/catalog/` | [spec](workflows/catalog/spec.md) |
| Staged promote | Superadmin promotes or demotes staged rows | A staged row is copied into or removed from `inferenceModels` | Same folder. These files moved with the catalog module and were not split. | [spec](workflows/staged-promote/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model ingestion | Writes `stagedModels` and `providers` during refresh. Promote reads that staging area. |
| Model scoring | Writes `inferenceModels.scoring`. |
| Model collections | Resolves collection members through the live catalog. |
| Drift | Reads registry changes after refresh. |

## Status

Moved. The whole `model-registry` module is `apps/control-plane/src/lib/features/model-registry/workflows/catalog/`.
