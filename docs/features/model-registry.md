# Feature: Model registry

## Purpose

Holds the global provider and model catalog: staged rows that ingestion writes, the live inference list tenants
browse, and the superadmin actions that publish staged rows into that list. The catalog is global; every
organization sees the same providers and models.

Non-goals:

- Pulling provider APIs into staging is [model ingestion](model-ingestion.md).
- The `scoring` field on an inference model is written by [model scoring](model-scoring.md).
- Named team lists of models are [model collections](model-collections.md).
- Structured multi-dimension comparison for a project is the analysis module
  (`pages/api/orgs/[orgId]/analysis/`).

## Workflows

### Browse the catalog

Trigger: any signed-in user opens **Model Registry** at `/app/registry` (detail at `/app/registry/[...modelRef]`) or
Compare at `/app/compare`.

Steps:

1. `RegistryBrowser.svelte` calls `GET /api/registry/inference-models` (filters: provider, capability, context,
   price, compliance, leaderboard score, status, multi-host) and `GET /api/registry/inference-models/by-ref` for
   detail. Both read `inferenceModels` through `InferenceRegistryService`.
2. `GET /api/registry/discovery-categories` returns the task categories used by the filters.
3. The older `GET /api/models`, `GET /api/models/[modelId]`, `GET /api/models/compare` (2–10 ids) and
   `GET /api/providers` read `stagedModels` and `providers`. Compare and benchmark screens use them because benchmark
   `modelIds` are staged (catalog) ids.

Invariants:

- Tenant browse reads `inferenceModels`, not `stagedModels`.
- All `/api/models*`, `/api/providers` and `/api/registry/*` routes are GET only and need only a session.

### Staged promote

Trigger: a superadmin reviews the **Staged** tab of `/app/admin/registry` and promotes or demotes rows.

Steps:

1. List staged rows (`GET /api/admin/registry/staged-models`), open one, preview a promote
   (`GET [stagedModelId]/promote-preview`) or a bulk promote (`POST promote-bulk-preview`).
2. `staged-promote-validation.ts` checks the row. On success `staged-to-inference.ts` maps it onto an
   `inferenceModels` document (`POST [stagedModelId]/promote`, or `POST promote-bulk`).
3. `POST [stagedModelId]/demote` deletes the inference row. Staging stays.
4. Promote, bulk promote and demote are audited (`model.create` or `model.update`, `model.bulk_promote`,
   `model.demote`). Provenance on the live row
   records the refresh job and source (`provenance.ts`).

Invariants:

- A refresh never promotes; promote is always a separate superadmin action.
- A validation failure leaves `inferenceModels` unchanged.

### Edit catalog records

Trigger: a superadmin edits a model, provider, discovery category or staged compliance data.

- `POST /api/admin/models`, `PUT` / `DELETE /api/admin/models/[modelId]` create, update and deprecate staged catalog
  models (deprecate sets `status: deprecated` and `deprecatedAt`). Audited as `model.create|update|deprecate`.
- `PUT /api/admin/providers/[providerId]` updates provider metadata (name, website, regions, data locations,
  certifications, terms URL).
- `PATCH /api/admin/registry/staged-models/[stagedModelId]/compliance` patches staged compliance fields.
- `/api/admin/registry/discovery-categories` (GET, POST, PUT) edits task categories
  (`/app/admin/discovery-categories`).
- `GET /api/admin/registry/inference-models` and `by-ref` list and open live rows on the **Inference** tab.

## Access

| Check | Routes |
| --- | --- |
| Session only (`requireAuth`) | `pages/api/models/`, `pages/api/providers/`, `pages/api/registry/` |
| `requireSuperadmin` | `pages/api/admin/models/`, `pages/api/admin/providers/`, `discovery-categories.ts`, staged `compliance.ts` |
| `requireSuperadminOrNotFound` | `pages/api/admin/registry/staged-models/` (except compliance), `pages/api/admin/registry/inference-models/` |

The RBAC catalog defines `model.browse` and `model.manage`, but no registry route checks either. `/app/admin/registry`
redirects non-superadmins to 404.

## Data

Written: `providers`, `stagedModels` (also written by ingestion), `inferenceModels` (promote, demote; `scoring` is
written by model scoring), `systemConfig` key `modelDiscoveryCategories`.

Read: `registryRefreshJobs` for provenance.

Indexes (`lib/db/migrations/001-init-schema.ts`): `providers.slug` is unique; `stagedModels` has a non-unique
`{ providerId, identifier }` index, so identifier uniqueness per provider is not enforced by the database.

Statuses: staged models are `active | preview | deprecated | inactive`; providers are `active | inactive`.

## Config and flags

No registry env var or feature flag. Discovery categories are the `systemConfig` key `modelDiscoveryCategories`
(`discovery-config.ts`). Scoring weights
live with model scoring; source keys live with model ingestion.

## Operations

All actions are request-scoped. The catalog has no schedule of its own; refresh schedules are model ingestion
(`/app/admin/jobs`). `/app/admin/registry?tab=refresh` redirects to Jobs; `/app/admin/providers` redirects to
`?tab=sources`. Provenance for a live model is at `/app/admin/provenance` (`pages/api/admin/provenance/`).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/model-registry/workflows/catalog/inference-registry.service.ts` | Tenant browse, detail, id resolution |
| `lib/features/model-registry/workflows/catalog/inference-model.repository.ts` | `inferenceModels` access |
| `lib/features/model-registry/workflows/catalog/model-registry.service.ts` | `/api/models` browse, compare, admin create/update/deprecate |
| `lib/features/model-registry/workflows/catalog/model-registry.repository.ts` | `stagedModels` and `providers` access |
| `lib/features/model-registry/workflows/catalog/admin-registry.service.ts` | Staged list, promote, demote, bulk |
| `lib/features/model-registry/workflows/catalog/staged-promote-validation.ts` | Promote checks |
| `lib/features/model-registry/workflows/catalog/staged-to-inference.ts` | Staged to inference mapping |
| `lib/features/model-registry/workflows/catalog/provenance.service.ts` | Provenance reads |
| `lib/features/model-registry/workflows/catalog/discovery-config.ts` | Discovery categories |
| `pages/api/registry/`, `pages/api/models/`, `pages/api/providers/` | Tenant read routes |
| `pages/api/admin/registry/`, `pages/api/admin/models/`, `pages/api/admin/providers/` | Superadmin routes |
| `components/registry/`, `components/admin/AdminModelRegistry.svelte` | Tenant browser and admin registry UI |

## Not built

- Provider create and provider detail routes (`POST /api/providers`, `GET /api/providers/[providerId]`).
- Permission checks with `model.browse` / `model.manage`.
- Full-text search across capabilities and provider names (search is a regex on name and identifier).
