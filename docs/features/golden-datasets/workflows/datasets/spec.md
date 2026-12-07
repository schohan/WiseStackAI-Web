# Workflow: Datasets

## Trigger and actor

A member with `dataset.create` uploads a dataset or adds a version.

## Steps

1. Check the permission and the tier limit.
2. Parse samples and store a version.
3. Point the dataset at that version.
4. Task settings (`PUT`): task type, field schema (field extraction), criteria (research, custom, or any type) and the includes-images flag. Criteria are normalized by `normalizeCriteria`: list markers stripped, duplicates dropped, at most 25, each at most 300 characters.

## Invariants

- Versions are immutable. A new upload is a new version.
- Samples used by a benchmark stay readable after later versions are added.
- The dataset belongs to one project in one org.
- `taskType` is one of: `document_qa`, `question_answering`, `field_extraction`, `classification`, `summarization`, `research`, `retrieval`, `chat_agent`, `custom` (`dataset-task-types.ts`). `question_answering` replaced `image_qa`; there is no read-time mapping for the old value.
- A research or custom dataset needs at least one criterion before a benchmark scores `rubric_score` (`criteriaDatasetProblem`).
- `hasImages` (or any case with files) limits benchmark candidates to vision-capable models.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/datasets` | List datasets |
| POST | `/api/orgs/:orgId/datasets` | Create a dataset |
| GET | `/api/orgs/:orgId/datasets/:datasetId` | Detail |
| PUT | `/api/orgs/:orgId/datasets/:datasetId` | Update metadata and task settings (task type, field schema, criteria, hasImages) |
| DELETE | `/api/orgs/:orgId/datasets/:datasetId` | Delete |
| GET | `/api/orgs/:orgId/datasets/:datasetId/suggested-metrics` | Metrics suggested from task type and cases |
| POST | `/api/orgs/:orgId/datasets/:datasetId/versions` | New version |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts` | Upload, version, delete, tier checks |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.ts` | Collection names and document shapes |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/golden-dataset.repository.ts` | Persistence |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/sample-catalog/` | Built-in sample JSON |
| `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/dataset-metrics.ts` | `inferSuggestedMetrics`, `criteriaMetrics` |
| `apps/control-plane/src/lib/dataset-task-types.ts` | Task types, criteria helpers, `readTaskFields` |
| `apps/control-plane/src/components/datasets/TaskTypePicker.svelte`, `DatasetTaskSettings.svelte`, `CriteriaEditor.svelte` | Task settings UI |
| `apps/control-plane/src/pages/api/orgs/[orgId]/datasets/` | Routes. Stay under `apps/control-plane/src/pages/` |
