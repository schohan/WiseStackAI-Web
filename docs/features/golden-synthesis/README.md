# Feature: Golden synthesis

## Purpose

Turns uploaded source documents into a draft golden dataset, then commits that draft as a dataset version.

## Non-goals

- The committed dataset belongs to golden datasets.
- The Execution Plane client stays in `apps/control-plane/src/lib/modules/synthesis-backend-client/`.
- Credit prices live in billing (`credit-costs.ts` stays with billing).

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Synthesis | A member uploads documents and starts a job | `goldenSynthesisJobs` holds drafts until commit creates a dataset | `apps/control-plane/src/lib/features/golden-synthesis/workflows/synthesis/` | [spec](workflows/synthesis/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Golden datasets | Commit creates the dataset and version. |
| Billing | Estimates and charges synthesis credits. |
| Admin ops | Superadmin list, detail, and cancel. |

## Status

Moved.
