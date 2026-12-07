# Feature: Golden synthesis

## Purpose

Turns pasted contexts, uploaded documents or images into draft test cases, then commits them as a dataset version. It also drafts a dataset's criteria from a plain description of a good answer. See [Datasets, task types and criteria](../../02-architecture/08-datasets-and-criteria.md) for diagrams.

## Non-goals

- The committed dataset belongs to golden datasets.
- The Execution Plane client stays in `apps/control-plane/src/lib/modules/synthesis-backend-client/`.
- Credit prices live in billing (`credit-costs.ts` stays with billing).

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Synthesis | A member pastes contexts, uploads documents or images, or asks for criteria | `goldenSynthesisJobs` holds drafts until commit creates a dataset; criteria drafts go back to the editor | `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/` | [spec](workflows/synthesis/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Golden datasets | Commit creates the dataset and version. |
| Billing | Estimates and charges synthesis credits. |
| Admin ops | Superadmin list, detail, and cancel. |

## Status

Moved.
