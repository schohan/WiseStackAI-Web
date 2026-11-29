# Schema: Quick Compare

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `quickCompares` | Quick Compare | One job per document. `job_id` is `_id`. Holds status, judgments, and winner. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` | Quick Compare | Model registry owns the catalog. Quick Compare reads candidates and scores. |
| `benchmarks` | Quick Compare | Benchmarks owns the run. Quick Compare may write a shortlist onto it. |
