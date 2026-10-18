# Workflow: Staged promote

## Trigger and actor

A superadmin reviews staged rows in the admin registry and promotes or demotes them. This workflow is documented with model ingestion because it is the operator step after a refresh. The code still lives in model registry.

## Steps

1. Authorize with `requireAuth` and `requireSuperadminOrNotFound` (compliance patch uses `requireSuperadmin`).
2. List staged models, or preview one promote / a bulk promote.
3. Promote copies a staged row into `inferenceModels` after `staged-promote-validation`. Demote removes it from the live catalog.
4. Provenance on the live row records the refresh job and provider connection that produced the staged data.

## Invariants

- Tenant browse reads `inferenceModels`, not `stagedModels`.
- Promote does not run inside the refresh worker. A refresh only fills the staging collection.
- This pass does not move these files. They stay beside the rest of the catalog module.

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
| `src/lib/modules/model-registry/staged-to-inference.ts` | Map a staged document onto an inference document |
| `src/lib/modules/model-registry/staged-promote-validation.ts` | Checks that must pass before promote |
| `src/lib/modules/model-registry/staged-sort.ts` | Staged list ordering |
| `src/lib/modules/model-registry/admin-registry.service.ts` | Promote, demote, and bulk operations |
| `src/lib/modules/model-registry/provenance.ts` | Provenance fields |
| `src/lib/modules/model-registry/provenance.service.ts` | Provenance reads, including the refresh job |
| `src/pages/api/admin/registry/staged-models/` | Routes. Stay under `src/pages/` |
