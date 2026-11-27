# Workflow: Catalog

## Trigger and actor

An authenticated user browses or compares models. A superadmin adds, updates, or deprecates a provider or live model.

## Steps

1. Read `inferenceModels` and `providers` for browse, detail, search, and compare.
2. Superadmin writes go through `model.manage` and are audited.
3. Deprecated models remain readable and drop out of new selection.

## Invariants

- The catalog is global. Every organization sees the same providers and live models.
- `identifier` plus `providerId` is unique for a model. Provider `slug` is globally unique.
- Status is `active`, `preview`, or `deprecated`.
- Tenant browse reads `inferenceModels`, not `stagedModels`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/models` | List and filter live models |
| GET | `/api/models/:modelId` | Model detail |
| POST | `/api/models` | Add a model |
| PUT | `/api/models/:modelId` | Update a model |
| DELETE | `/api/models/:modelId` | Deprecate a model |
| GET | `/api/models/compare` | Compare models |
| GET | `/api/providers` | List providers |
| GET | `/api/providers/:providerId` | Provider detail |

Admin live-catalog routes stay under `/api/admin/registry/inference-models` and `/api/admin/models`.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/inference-registry.service.ts` | Live catalog reads |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/inference-model.schema.ts` | `inferenceModels` document |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.service.ts` | Search, compare, deprecation |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/model-registry.schema.ts` | `providers` and `stagedModels` documents |
| `apps/control-plane/src/pages/api/models/` | Tenant and public catalog routes |
| `apps/control-plane/src/pages/api/providers/` | Provider routes |
