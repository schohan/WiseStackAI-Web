# Schema: Golden synthesis

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `goldenSynthesisJobs` | Synthesis | Job options, draft samples, credit estimate, status. |
| `datasetSourceDocuments` | Synthesis | Uploaded source file metadata. |

Commit writes `goldenDatasets` and `goldenDatasetVersions` through the golden datasets feature.

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `billingAccounts` | Synthesis | Billing owns the credit balance charged for a job. |
