# Schema: Golden datasets

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `goldenDatasets` | Datasets | Dataset metadata, `projectId`, current version pointer, sharing, and task settings: `taskType`, `fieldSchema`, `criteria: string[]` (≤25), `hasImages`. |
| `goldenDatasetVersions` | Datasets | Immutable version: samples and file reference. A sample may carry its own `rubric` criteria and case files. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `billingAccounts` | Datasets | Billing owns the plan used for dataset count and storage caps. |
