# Feature: Model collections

## Purpose

Stores org-scoped, named lists of catalog models so a team can reuse the same set, share it, export it, and start a
benchmark from it.

Non-goals:

- The live catalog belongs to [model registry](model-registry.md). A collection stores inference ids and resolves
  them to catalog ids on demand; it never copies catalog documents.
- Running the benchmark belongs to [benchmarks](benchmarks.md). A collection only supplies the model list.

## Workflows

### Manage a collection

Trigger: a member opens **Model Collections** at `/app/collections`, or saves a selection from the Model Registry
(`components/registry/SaveToCollectionModal.svelte`). Legacy `/app/registry?tab=collections` redirects to
`/app/collections`.

Steps:

1. The route checks the session and an any-of permission list (see Access).
2. List and create resolve the caller's active team (`resolveTeamIdForRequest`); a `teamId` that differs from the
   active team is refused with `TEAM_MISMATCH`. `GET ?scope=accessible` lists what the member can see across teams.
3. Create and update write `inferenceIds` (and optional `modelIds`) on `modelCollections`. Update also accepts
   `addInferenceIds` / `removeInferenceIds` style patches. Names are unique per scope.
4. Create, update, delete and share-token creation write an audit entry (`collection.create|update|delete`).

Invariants:

- A collection belongs to one organization and to one team, or to none (`teamId: null`, org-wide).
- Visibility is `private`, `team` or `org`. A private collection is visible only to its creator
  (`collection-access.ts`).
- Collections created by a superadmin are hidden from non-superadmins (returned as 404).

### Share and export

Trigger: a member clicks Share or Export on a collection.

Steps:

1. `POST [collectionId]/share` creates a share token once (`ensureShareToken`) and returns
   `/app/collections/shared/<token>`.
2. The shared page `/app/collections/shared/[shareToken]` reads it through `GET by-share/[shareToken]`. The reader
   must be signed in, belong to the org, and hold a read permission; private collections still 404 for others.
3. `GET [collectionId]/export` returns a JSON file (attachment) with each inference id and its resolved catalog model.

### Benchmark from a collection

Trigger: **Benchmark** on a collection, or the deep link `/app/collections?collection=<id>&benchmark=1`. The old
`/app/collections/[collectionId]/evaluate` redirects to that link.

Steps:

1. `CollectionBenchmarkDialog.svelte` asks for a project (or offers `/app/projects/new?collectionId=`).
2. It opens `/app/projects/<projectId>/compare/dataset?collectionId=<id>`, so every benchmark belongs to a project.
3. The benchmark model picker (`components/find/CollectionModelPicker.svelte`) calls `GET [collectionId]/eval-models`,
   which resolves inference ids to catalog `modelIds`
   (`InferenceRegistryService.resolveCatalogModelIds`) and reports `unresolvedInferenceIds`.

Invariant: an inference id that no longer resolves is reported, not deleted from the list.

## Access

Permissions are any-of lists in `collection-permissions.ts`. Project permissions are accepted aliases.

| Action | Accepted permissions |
| --- | --- |
| List, read, share, export, eval-models, by-share | `collection.read`, `project.read`, `model.browse` |
| Create | `collection.create`, `project.create` |
| Update | `collection.update`, `project.update` |
| Delete | `collection.delete`, `project.delete` |

## Data

Written: `modelCollections` (`name`, `description`, `inferenceIds`, optional `modelIds`, `visibility`, `teamId`,
optional `shareToken`, `createdBy`).

Read: `inferenceModels` and `stagedModels` / `providers` (owned by model registry) to resolve ids for eval-models and
export.

## Config and flags

No collection-specific env var, feature flag or `systemConfig` key.

## Operations

All actions are request-scoped. There is no schedule and nothing to cancel.

## Code map

| Path | Role |
| --- | --- |
| `lib/features/model-collections/workflows/collections/model-collection.service.ts` | Create, update, delete, share token, eval-models, export |
| `lib/features/model-collections/workflows/collections/model-collection.repository.ts` | Mongo access and visibility filters |
| `lib/features/model-collections/workflows/collections/model-collection.schema.ts` | `modelCollections` document and errors |
| `lib/features/model-collections/workflows/collections/collection-permissions.ts` | Permission alias lists |
| `lib/features/model-collections/workflows/collections/collection-access.ts` | Private-visibility check |
| `lib/features/model-collections/workflows/collections/model-collection-resolver.ts` | Inference id to catalog id sync |
| `pages/api/orgs/[orgId]/model-collections/` | Routes: index (GET, POST), `[collectionId].ts` (GET, PUT, DELETE), `[collectionId]/share.ts`, `export.ts`, `eval-models.ts`, `by-share/[shareToken].ts` |
| `pages/app/collections.astro`, `pages/app/collections/` | Hub page, shared view, legacy evaluate redirect |
| `components/collections/` | Hub, list and detail panels, Benchmark dialog, shared view |
| `lib/registry/model-collection-api.ts` | Browser client for the routes |
