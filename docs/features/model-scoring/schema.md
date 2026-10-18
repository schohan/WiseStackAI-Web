# Schema: Model scoring

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `inferenceModels` | Scoring | Writes `scoring` (`computedScore`, `finalScore`, `manualBoost`, `categoryRanks`). The rest of the document belongs to model registry. |
| `systemConfig` | Scoring | Global profile at key `modelScoring`. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` | Scoring | Model registry owns the catalog document. Scoring reads attributes needed by the formula. |
