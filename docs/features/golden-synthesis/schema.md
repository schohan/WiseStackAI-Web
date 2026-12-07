# Schema: Golden synthesis

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `goldenSynthesisJobs` | Synthesis | Mode, options, draft samples, credit estimate, status. `draft_criteria` jobs also store `criteriaDescription`, `taskLabel` and `draftCriteria`. |
| `datasetSourceDocuments` | Synthesis | Uploaded source file metadata. |

Commit writes `goldenDatasets` and `goldenDatasetVersions` through the golden datasets feature.

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `billingAccounts` | Synthesis | Billing owns the credit balance charged for a job. |
