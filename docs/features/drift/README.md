# Feature: Drift

## Purpose

Watches the catalog for price and quality changes, raises alerts, and can start a re-benchmark when an approved model slips.

## Non-goals

- The catalog write path is model ingestion and model registry.
- The benchmark run itself is the benchmarks feature. Drift only starts it.
- Credit charges for a functional check follow billing.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Watch | A registry refresh finishes, or the daily or weekly scheduler fires | `driftAlerts` records what changed. Config lives on `driftConfigs`. | `apps/control-plane/src/lib/features/drift/workflows/watch/` | [spec](workflows/watch/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Model ingestion | Calls `scanWatchedApprovedModels` after a refresh. A scan failure is logged and does not fail ingest. |
| Model registry | Supplies current and previous model rows. |
| Benchmarks | Re-evaluate creates a run. |
| Billing | Functional checks consult the drift credit budget. |

## Status

Moved.
