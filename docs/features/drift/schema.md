# Schema: Drift

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `driftAlerts` | Watch | One alert: lifecycle, kind, and optional re-benchmark id. |
| `driftConfigs` | Watch | Org thresholds, `publishFunctionalAlerts`, `scoreTolerance`, `maxCreditsPerRun`. |
| `driftWatchSnapshots` | Watch | Last compared catalog snapshot. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` / `stagedModels` | Watch | Model registry owns the rows being compared. |
| `benchmarks` | Watch | Benchmarks owns the run created by re-evaluate. |
