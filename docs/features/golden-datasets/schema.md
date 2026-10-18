# Schema: Golden datasets

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `goldenDatasets` | Datasets | Dataset metadata, current version pointer, sharing. |
| `goldenDatasetVersions` | Datasets | Immutable version: samples and file reference. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `billingAccounts` | Datasets | Billing owns the plan used for dataset count and storage caps. |
