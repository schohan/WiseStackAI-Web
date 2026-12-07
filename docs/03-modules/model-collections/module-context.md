# Model collections module

Org-scoped **named lists** of inference catalog models (`inferenceIds`), resolved to catalog `modelIds` for benchmarks.

## Relationship to Model Registry

Collections are managed in the app under **Model Collections** (`/app/collections`), next to Datasets. The Model Registry browses the catalog and can save a selection into a collection. Legacy `/app/registry?tab=collections` redirects to `/app/collections`.

- **Model Registry:** global inference catalog (`/api/registry/inference-models`)
- **Model Collections:** `GET /api/orgs/:orgId/model-collections?scope=accessible` lists the collections a member can see across their teams

## Data

- Mongo: `modelCollections`
- Fields: `inferenceIds`, optional `modelIds` (synced to `stagedModels` via `InferenceRegistryService.resolveCatalogModelIds`)

## Permissions

`collection.create|read|update|delete` (see RBAC seeds); also accepted via `project.*` and `model.browse` (`collection-permissions.ts`).

## Deep links

| Route | Purpose |
| --- | --- |
| `/app/collections?collection=` | Open a collection in Model Collections |
| `/app/collections/[id]/evaluate` | Redirects to `/app/collections?collection=<id>&benchmark=1`, which opens the project picker; benchmarks are created in `/app/projects/:id/benchmark/new?collectionId=` |
| `/app/collections/shared/[token]` | Shared read-only view |
