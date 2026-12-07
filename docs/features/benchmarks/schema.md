# Schema: Benchmarks

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `benchmarks` | Runs | Run record: status, progress, config, recommendations, share list. |
| `benchmarkResults` | Runs | Per-case scores, model responses and evaluator evidence (judge verdicts, including per-criterion `rubric_score` verdicts). |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `goldenDatasets` | Runs | Golden datasets owns samples, field schema and criteria. The run stores a version ref. |
| `projects` | Runs | The project owns the benchmark and its default prompt. |
| `stagedModels` / `inferenceModels` | Runs | Model registry owns catalog metadata copied onto the request. |
| `billingAccounts` | Runs | Billing owns the credit balance checked before enqueue. |
