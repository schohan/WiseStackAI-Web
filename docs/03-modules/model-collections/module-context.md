# Model collections module

Org-scoped **named lists** of inference catalog models (`inferenceIds`), resolved to catalog `modelIds` for evaluations.

## Relationship to Model Registry

Collections are managed in the app under **Model Registry → Collections** (`/app/registry?tab=collections`). Legacy `/app/collections` redirects there.

- **Browse** tab: global inference catalog (`/api/registry/inference-models`)
- **Collections** tab: `GET/POST /api/orgs/:orgId/model-collections` (requires active team)

## Data

- Mongo: `modelCollections`
- Fields: `inferenceIds`, optional `modelIds` (synced to `stagedModels` via `InferenceRegistryService.resolveCatalogModelIds`)

## Permissions

`collection.create|read|update|delete` (see RBAC seeds); aliased from `preset.*` and `model.browse` for some roles.

## Deep links

| Route | Purpose |
| --- | --- |
| `/app/registry?tab=collections&collectionId=` | Open collection in manager |
| `/app/collections/[id]/evaluate` | Start evaluation from collection (unchanged path) |
| `/app/collections/shared/[token]` | Shared read-only view |
