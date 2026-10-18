# Schema: Model ingestion

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `providerConnections` | Source management | Provider source, adapter, status, and AES-256-GCM credentials. Plaintext secrets are not stored. |
| `registryRefreshJobs` | Job management | One run: status, trigger (`manual` or `scheduled`), sources, progress, stats, error. |
| `registryRefreshOutcomes` | Job management | Per-source outcome for a run. |
| `stagedModels` | Job management | Upserted catalog rows from OpenRouter, Artificial Analysis, and direct provider lists. |
| `providers` | Job management | Provider rows created or updated while ingesting. |

Staged promote writes `inferenceModels`. That write stays in model registry.

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `inferenceModels` | Job management | Model registry owns the live catalog. Source reconcile reads it when repointing a promoted model. |
| `auditLogs` | Source management, job management | Audit module owns the collection. These workflows append entries through it. |
| `platformJobs` | Job management | Platform jobs owns the schedule. A due job calls `planRegistryRefresh`. |
