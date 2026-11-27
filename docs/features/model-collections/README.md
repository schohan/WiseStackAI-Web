# Feature: Model collections

## Purpose

Stores org-scoped named lists of inference models so a team can reuse the same set for evaluations.

## Non-goals

- The live catalog is model registry. A collection stores inference ids and resolves them to catalog model ids.
- Running the evaluation is the evaluations feature.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Collections | A member creates or edits a list on Model Collections | `modelCollections` holds the named list for the active team | `apps/control-plane/src/lib/features/model-collections/workflows/collections/` | [spec](workflows/collections/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model registry | Browse tab and catalog id resolution. |
| Evaluations | A collection can start an evaluation. The eval run is not stored here. |

## Status

Moved.
