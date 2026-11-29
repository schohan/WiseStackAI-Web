# Feature: Model ingestion

## Purpose

Keeps the global model catalog current by storing provider sources, running refresh jobs, and leaving staged rows for a superadmin to promote.

## Non-goals

- The live inference catalog and browse UI belong to model registry.
- Score recomputation belongs to model scoring. Job management calls it after a successful ingest.
- Drift watches belong to drift. Job management calls the watched-approved-model scan after ingest.
- Audit storage belongs to the audit module. Source and job changes write through it.
- Job schedules belong to platform jobs (`apps/control-plane/src/lib/modules/platform-jobs/`). This feature runs the refresh those schedules start.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Source management | Superadmin creates, updates, imports, or deletes a provider connection | `providerConnections` holds the source and its encrypted credentials | `apps/control-plane/src/lib/features/model-ingestion/workflows/source-management/` | [spec](workflows/source-management/spec.md) |
| Job management | Superadmin runs a job now, or a platform job schedule fires | Active sources are pulled into `providers` and `stagedModels`; the run is stored on `registryRefreshJobs` | `apps/control-plane/src/lib/features/model-ingestion/workflows/job-management/` | [spec](workflows/job-management/spec.md) |
| Staged promote | Superadmin promotes or demotes staged rows | Selected staged models are copied into or removed from `inferenceModels` | `apps/control-plane/src/lib/features/model-registry/workflows/catalog/` | [spec](../model-registry/workflows/staged-promote/spec.md) |

Staged promote stays in model registry for this pass. Splitting those files out of the catalog module would move catalog reads in the same change.

Source adapters (OpenRouter, Artificial Analysis, direct OpenAI-compatible and Anthropic lists) live inside job management. They are not a separate workflow.

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model registry | Owns `inferenceModels` and the promote implementation. Ingest writes `stagedModels` and `providers`. |
| Model scoring | Recomputes scores after ingest. A scoring failure is recorded on the run and does not fail ingest. |
| Drift | Scans watched approved models after ingest. |
| Audit | Stores source and job audit entries. |
| Platform jobs | Stores the hourly, daily, or weekly UTC schedule and the Run now action. |

## Status

Moved. Domain code for source management and job management is under `apps/control-plane/src/lib/features/model-ingestion/`. Staged promote moved with the model registry catalog and was not split out of that module.
