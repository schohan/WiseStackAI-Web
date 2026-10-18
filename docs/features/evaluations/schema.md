# Schema: Evaluations

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `evaluations` | Runs | Run record: status, progress, config, recommendations, share list. |
| `evaluationResults` | Runs | Per-sample scores and model responses. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `goldenDatasets` | Runs | Golden datasets owns samples. The run stores a version ref. |
| `presets` | Runs | Presets owns scenario requirements. |
| `stagedModels` / `inferenceModels` | Runs | Model registry owns catalog metadata copied onto the request. |
| `billingAccounts` | Runs | Billing owns the credit balance checked before enqueue. |
