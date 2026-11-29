# Feature: Model scoring

## Purpose

Computes a weighted score for each live catalog model and stores it on the inference document so ranking and Quick Compare preview can read it.

## Non-goals

- Ingesting catalog rows is model ingestion. Scoring runs after a successful ingest and does not own the job.
- Workspace bake-offs are Quick Compare. Scoring only ranks the catalog.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Scoring | Superadmin edits the profile or boost, or a registry refresh finishes | `inferenceModels.scoring` holds computed and final scores | `apps/control-plane/src/lib/features/model-scoring/workflows/scoring/` | [spec](workflows/scoring/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model registry | Owns `inferenceModels`. Scoring writes the `scoring` field only. |
| Model ingestion | Calls recompute after ingest. A scoring failure is recorded on the refresh run. |
| Quick Compare | Reads preview ranking. Gated by `enableQuickCompare`. |

## Status

Moved.
