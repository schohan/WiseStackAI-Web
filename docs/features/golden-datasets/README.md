# Feature: Golden datasets

## Purpose

Stores versioned golden datasets and their samples so benchmarks and synthesis have a durable input.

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
| Golden synthesis | Creates a dataset on commit. |
| Benchmarks | Reads a version's samples. |
| Billing | Tier limits on count and storage. |

## Status

Moved.
