# Feature: Drift

## Purpose

Watches the catalog for price and quality changes, raises alerts, and can start a re-evaluation when a champion slips.

## Non-goals

- The catalog write path is model ingestion and model registry.
- The evaluation run itself is the evaluations feature. Drift only starts it.
- Credit charges for a functional check follow billing.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Watch | A registry refresh finishes, or the daily or weekly scheduler fires | `driftAlerts` records what changed. Config lives on `driftConfigs`. | `apps/control-plane/src/lib/features/drift/workflows/watch/` | [spec](workflows/watch/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model ingestion | Calls `scanWatchedChampions` after a refresh. A scan failure is logged and does not fail ingest. |
| Model registry | Supplies current and previous model rows. |
| Evaluations | Re-evaluate creates a run. |
| Billing | Functional checks consult the drift credit budget. |

## Status

Moved.
