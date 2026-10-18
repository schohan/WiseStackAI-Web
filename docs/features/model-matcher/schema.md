# Schema: Model matcher

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `modelMatchers` | Matcher | One job per document. `job_id` is `_id`. Holds status, judgments, and winner. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` | Matcher | Model registry owns the catalog. Matcher reads candidates and scores. |
| `evaluations` | Matcher | Evaluations owns the run. Matcher may write a shortlist onto it. |
