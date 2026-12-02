# Workflow: Collections

## Trigger and actor

A team member with a collection or preset permission manages a named model list.

## Steps

1. Check the matching permission list and the active team.
2. Store `inferenceIds` on `modelCollections`.
3. Resolve those ids to catalog `modelIds` when a benchmark or export needs them.

## Invariants

- A collection belongs to an organization and a team.
- Sharing is `private`, `team`, or `org`.
- The list does not copy catalog documents.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/model-collections` | List collections |
| POST | `/api/orgs/:orgId/model-collections` | Create a collection |
| GET | `/api/orgs/:orgId/model-collections/:collectionId` | Read one collection |
| PUT | `/api/orgs/:orgId/model-collections/:collectionId` | Update a collection |
| DELETE | `/api/orgs/:orgId/model-collections/:collectionId` | Delete a collection |

Deep links: `/app/collections?collection=` (add `&benchmark=1` to open the Benchmark dialog), `/app/collections/shared/:token`. The old `/app/collections/:id/evaluate` redirects to the Benchmark dialog. "Benchmark" asks for a workspace and opens `/app/workspaces/:id/benchmark/new?collectionId=`, so every benchmark belongs to a workspace. Legacy `/app/registry?tab=collections` redirects to Model Collections.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/model-collections/workflows/collections/model-collection.service.ts` | Create, update, delete, share |
| `apps/control-plane/src/lib/features/model-collections/workflows/collections/model-collection.schema.ts` | `modelCollections` document |
| `apps/control-plane/src/lib/features/model-collections/workflows/collections/collection-permissions.ts` | Permission aliases |
| `apps/control-plane/src/lib/features/model-collections/workflows/collections/model-collection-resolver.ts` | Inference id to catalog model id |
| `apps/control-plane/src/pages/api/orgs/[orgId]/model-collections/` | Routes. Stay under `apps/control-plane/src/pages/` |
