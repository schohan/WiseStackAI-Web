# Workflow: Staged promote

## Trigger and actor

A superadmin reviews staged rows in the admin registry and promotes or demotes them. Ingestion fills `stagedModels`. This workflow publishes a row into the live catalog.

## Steps

1. Authorize with `requireSuperadminOrNotFound` (compliance patch uses `requireSuperadmin`).
2. List staged models, or preview one promote or a bulk promote.
3. `staged-promote-validation` runs. Promote copies the staged row into `inferenceModels` via `staged-to-inference`. Demote removes it from the live catalog.
4. Provenance on the live row records the refresh job and provider connection.

## Invariants

- Promote does not run inside the refresh worker.
- These files share the catalog folder. They were not split into model ingestion, because they import the catalog schema and repositories in the same module.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/registry/staged-models` | List staged models |
| GET | `/api/admin/registry/staged-models/:stagedModelId` | Staged model detail |
| GET | `/api/admin/registry/staged-models/:stagedModelId/promote-preview` | Preview one promote |
| POST | `/api/admin/registry/staged-models/:stagedModelId/promote` | Promote one staged model |
| POST | `/api/admin/registry/staged-models/:stagedModelId/demote` | Demote one staged model |
| POST | `/api/admin/registry/staged-models/promote-bulk-preview` | Preview a bulk promote |
| POST | `/api/admin/registry/staged-models/promote-bulk` | Promote many staged models |
| PATCH | `/api/admin/registry/staged-models/:stagedModelId/compliance` | Patch staged compliance metadata |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/staged-to-inference.ts` | Map a staged document onto an inference document |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/staged-promote-validation.ts` | Checks that must pass before promote |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/staged-sort.ts` | Staged list ordering |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/admin-registry.service.ts` | Promote, demote, and bulk operations |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/provenance.ts` | Provenance fields |
| `apps/control-plane/src/lib/features/model-registry/workflows/catalog/provenance.service.ts` | Provenance reads |
| `apps/control-plane/src/pages/api/admin/registry/staged-models/` | Routes. Stay under `apps/control-plane/src/pages/` |
