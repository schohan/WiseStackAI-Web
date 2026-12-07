# Feature: Golden datasets

## Purpose

Stores versioned golden datasets and their samples so benchmarks and synthesis have a durable input. Each dataset belongs to one project and has a **task type** (what is being tested), optional **criteria** (what a good answer does) and an **includes images** flag. See [Datasets, task types and criteria](../../02-architecture/08-datasets-and-criteria.md) for diagrams.

## Non-goals

- Generating samples from documents is golden synthesis. Commit writes through this feature.
- Running the eval is benchmarks.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Datasets | A member uploads, versions, or deletes a dataset | `goldenDatasets` and `goldenDatasetVersions` hold metadata and samples | `apps/control-plane/src/lib/features/golden-datasets/workflows/datasets/` | [spec](workflows/datasets/spec.md) |

The sample catalog JSON files move with this folder.

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Golden synthesis | Creates a dataset on commit. Drafts criteria (`draft_criteria` mode). |
| Benchmarks | Reads a version's samples, field schema and criteria. Suggests metrics from the task type. |
| Billing | Tier limits on count and storage. |

## Status

Moved.
