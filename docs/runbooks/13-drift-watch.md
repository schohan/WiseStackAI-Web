# Runbook: Drift watch

## What and when

After a model is approved, drift watch re-checks it on a daily or weekly schedule and raises an alert when quality drops. Scans cost credits. Members turn it on per benchmark; access to drift is checked per org.

## Code path

1. Turn on: `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/drift-watch.ts`. Org settings: `apps/control-plane/src/pages/api/orgs/[orgId]/drift/config.ts`; access check: `apps/control-plane/src/pages/api/orgs/[orgId]/drift/access.ts`.
2. Schedule: the maintenance endpoint (see 10) calls `runDueDriftScans` in `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scheduler.ts`. It scans orgs whose `schedule` is `daily` (last scan over 24 hours ago) or `weekly` (over 7 days ago).
3. Scan: `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scanner.ts` compares fresh results with the stored snapshot. Functional re-checks run through `apps/control-plane/src/lib/features/drift/workflows/watch/drift-functional-runner.ts`, which queues a benchmark run (see 08) and reads it back with `reconcileWithJob`. Service logic: `apps/control-plane/src/lib/features/drift/workflows/watch/drift.service.ts`.
4. Charges: costs in `apps/control-plane/src/lib/features/billing/workflows/accounts/credit-costs.ts` (`driftMonitorInteraction` 0.1, quality and safety analysis 0.2 each); ledger reasons `drift_monitor`, `quality_analysis`, `safety_analysis`.
5. Alerts: `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/index.ts`; acknowledge or resolve one with `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/[alertId].ts`. Alerts also go out as notifications and webhooks.

## Data

| Collection | Notes |
| --- | --- |
| `driftConfigs` | `schedule`, `lastScheduledScanAt`, thresholds |
| `driftWatchSnapshots` | Baseline results to compare against |
| `driftAlerts` | `status`, severity, what changed |
| `creditUsageRecords` | Drift charges |

## Settings

`MAINTENANCE_WORKER_SECRET` and a running cron (without it, no scans run). A running worker for functional re-checks (see 08). The drift feature flag (Admin → Feature flags).

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/drift apps/control-plane/src/lib/features/drift`.
- Manual: turn on drift watch for a completed benchmark, set `lastScheduledScanAt` back two days in `driftConfigs`, then call maintenance (see 10). Expect a new `lastScheduledScanAt`, drift charges in `creditUsageRecords`, and an alert if results changed.

## Debug it

- `db.driftConfigs.find({organizationId: O})`: check `schedule` and `lastScheduledScanAt`.
- `db.driftAlerts.find({organizationId: O}).sort({createdAt:-1}).limit(5)`.
- No scans at all: the cron isn't calling maintenance (see 10).

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| No scans ever run | No cron, or wrong `MAINTENANCE_WORKER_SECRET` | See 10 |
| Scan skipped for one org | Not due yet, or too few credits | Wait, or top up (see 09) |
| Re-check stays pending | No worker is running, or the benchmark job failed | Start a worker; check `jobQueue` (see 08) |
| Many false alerts | Thresholds too tight, or a noisy judge | Raise thresholds in drift config |
| 403 on drift pages | Drift isn't available to the org, or the role lacks access | Check `drift/access.ts` result and the role |

## Undo

Turn drift watch off for the benchmark. Resolve alerts that were wrong. Charges for scans aren't refunded.
