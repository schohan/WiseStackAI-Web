# Workflow: Datasets

## Trigger and actor

A member with `dataset.create` uploads a dataset or adds a version.

## Steps

1. Check the permission and the tier limit.
2. Parse samples and store a version.
3. Point the dataset at that version.

## Invariants

- Versions are immutable. A new upload is a new version.
- Samples used by an evaluation stay readable after later versions are added.
- The dataset is org-scoped.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/datasets` | List datasets |
| POST | `/api/orgs/:orgId/datasets` | Create a dataset |
| GET | `/api/orgs/:orgId/datasets/:datasetId` | Detail |
| PUT | `/api/orgs/:orgId/datasets/:datasetId` | Update metadata |
| DELETE | `/api/orgs/:orgId/datasets/:datasetId` | Delete |
| POST | `/api/orgs/:orgId/datasets/:datasetId/versions` | New version |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts` | Upload, version, delete, tier checks |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.ts` | Collection names and document shapes |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.repository.ts` | Persistence |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/sample-catalog/` | Built-in sample JSON |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/` | Routes. Stay under `apps/control-plane/src/pages/` |
