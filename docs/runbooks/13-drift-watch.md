# Runbook: Drift watch

## What and when

After a model is approved, drift watch re-checks it on a daily or weekly schedule and raises an alert when something changes: registry price, deprecation, capabilities, compliance data, a better new model, or a drop in quality on a functional re-check. Members turn it on per benchmark. Drift is behind the release flag `enableDriftMonitoring`, which is off for every org until a superadmin turns it on (Admin → Feature flags).

## Code path

1. Turn on: `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/drift-watch.ts`. Org settings: `apps/control-plane/src/pages/api/orgs/[orgId]/drift/config.ts`; access check: `apps/control-plane/src/pages/api/orgs/[orgId]/drift/access.ts`.
2. Schedule: the maintenance command (see 10) calls `runDueDriftScans` in `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scheduler.ts`. It scans orgs whose `schedule` is `daily` (last scan over 24 hours ago) or `weekly` (over 7 days ago).
3. Scan: `apps/control-plane/src/lib/features/drift/workflows/watch/drift-scanner.ts` compares the approved model's current registry entry (pricing, status, capabilities, compliance data) with the stored snapshot in `driftWatchSnapshots`, and looks for new models that meet the project's requirements. Functional re-checks run through `apps/control-plane/src/lib/features/drift/workflows/watch/drift-functional-runner.ts`, which queues a benchmark run (see 08) and reads it back with `reconcileWithJob`. Service logic: `apps/control-plane/src/lib/features/drift/workflows/watch/drift.service.ts`.
4. Charges: registry scans cost nothing. A functional re-check is an ordinary benchmark run and is charged like one (see 08). It is skipped when its estimate is above the drift config's `maxCreditsPerRun`. Turning a watch on needs a minimum credit balance (`DRIFT_MONITOR_MIN_CREDITS` in `apps/control-plane/src/lib/features/drift/workflows/watch/drift-access.ts`).
5. Alerts: `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/index.ts`; acknowledge or resolve one with `apps/control-plane/src/pages/api/orgs/[orgId]/drift/alerts/[alertId].ts`. Alerts also go out as in-app notifications (when the drift config's `notifyInApp` is on) and as `drift.alert.*` webhooks. They are not emailed.

## Data

| Collection | Notes |
| --- | --- |
| `driftConfigs` | `schedule`, `lastScheduledScanAt`, thresholds |
| `driftWatchSnapshots` | Baseline results to compare against |
| `driftAlerts` | `status`, severity, what changed |
| `jobQueue`, `benchmarks` | Functional re-checks (benchmark runs) |

## Settings

A running scheduler, which runs maintenance (without it, no scans run; see 10). A running worker for functional re-checks (see 08). The `enableDriftMonitoring` flag turned on for the org (Admin → Feature flags); with it off, scans skip the org and drift pages return 403.

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/drift apps/control-plane/src/lib/features/drift`.
- Manual: turn on drift watch for a completed benchmark, set `lastScheduledScanAt` back two days in `driftConfigs`, then call maintenance (see 10). Expect a new `lastScheduledScanAt`, and an alert if the model's registry entry changed (for example, edit its pricing first). A functional re-check also queues a benchmark run in `jobQueue`.

## Debug it

- `db.driftConfigs.find({organizationId: O})`: check `schedule` and `lastScheduledScanAt`.
- `db.driftAlerts.find({organizationId: O}).sort({createdAt:-1}).limit(5)`.
- No scans at all: maintenance isn't running (see 10).

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| No scans ever run | The scheduler isn't running | See 10 |
| Scan skipped for one org | Not due yet, org suspended, `enableDriftMonitoring` off, or drift config disabled | Wait, or check the flag and `driftConfigs.enabled` |
| Re-check never runs | Its estimate is above `maxCreditsPerRun`, or no challenger models qualify | Raise the cap in drift config |
| Re-check stays pending | No worker is running, or the benchmark job failed | Start a worker; check `jobQueue` (see 08) |
| Many false alerts | Thresholds too tight, or a noisy judge | Raise thresholds in drift config |
| 403 on drift pages | `enableDriftMonitoring` is off for the org, or the role lacks `drift.view` / `drift.configure` (`org.manage` for drift config) | Check the `drift/access.ts` result and the role |

## Undo

Turn drift watch off for the benchmark. Resolve alerts that were wrong. Re-check benchmark runs follow the benchmark refund rules (see 08).
