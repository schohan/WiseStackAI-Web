# Runbook: Reporting, spend and scheduled maintenance

## What and when

Org admins generate reports (cost planning, decision audit, compliance conformity) and download them as JSON or CSV. Spend pages show where credits went. A maintenance pass, run on a schedule by the `scheduler` container, does the periodic work. Reports need `report.generate` and `report.export`.

## Code path

1. Reports UI: `src/pages/app/settings/reports.astro`.
2. Generate: `src/pages/api/orgs/[orgId]/reports/index.ts` (POST) → `ReportService.generate` in `src/lib/modules/report/report.service.ts`. It stores a snapshot (`buildPayload`); types are in `src/lib/modules/report/report.schema.ts`.
3. Download: `src/pages/api/orgs/[orgId]/reports/[reportId]/download.ts`.
4. Spend: org page `src/pages/app/spend.astro`, platform page `src/pages/app/admin/spend.astro`. Both read `creditUsageRecords` through `src/lib/features/spend/workflows/reporting/credit-spend.service.ts`.
5. Maintenance: the image command `main.mjs maintenance` (`src/runtime/main.ts`) calls `runMaintenance` in `src/lib/modules/maintenance/maintenance.ts`. The `scheduler` service in `deploy/compose.yaml` runs it every `MAINTENANCE_INTERVAL_SECONDS` (300); on a managed platform, a scheduled task runs the same command; in development `pnpm dev:full` starts `scripts/dev-scheduler`, which runs it at the same interval (`pnpm dev:test` and `pnpm dev:e2e` do not, so tests stay predictable). A lease in `maintenanceLease` (15 minutes, freed when the pass ends) lets only one pass run at a time, so overlapping schedules are safe. Each pass runs:
   - `runDueDriftScans` and `runDuePromptChecks` (answer checks; see 13)
   - `runDueBenchmarks` (scheduled benchmarks; see 08)
   - `reconcileStaleExecutionJobs` (stuck runs; see 08)
   - `runDuePlatformJobs` (queues due registry refreshes; a worker runs them, see `docs/features/model-ingestion.md`)
   - `runDueWebhookDeliveries` (webhook retries)
   - `purgeExpiredCaseFiles`, `purgeExpiredAuditLogs` (retention)
   - `autoFillExamples`.

## Data

| Collection | Notes |
| --- | --- |
| `reportSnapshots` | One per generated report, with its payload |
| `creditUsageRecords` | Source for spend pages |
| `auditLogs` | Source for decision audit; purged after retention |
| `webhookDeliveries`, `platformJobs`, `registryRefreshJobs` | Advanced by maintenance |
| `maintenanceLease` | One document, `_id: "maintenance"`: who runs the current pass and until when |

## Settings

Audit and case-file retention settings. `MAINTENANCE_INTERVAL_SECONDS` on the scheduler (default 300; in development, set it in the shell, not `.env`). The command needs the same database settings as the app (`main.mjs check-env maintenance` lists any that are missing).

## Test it

- Unit: `npx vitest run src/test/modules/report src/lib/features/spend src/test/modules/platform-jobs src/test/modules/webhook src/lib/modules/maintenance`.
- E2E: `pnpm test:e2e engineering-leader.spec.ts finance-user.spec.ts`.
- Manual maintenance run:

```bash
deploy/ops maintenance <env>                                   # a deployed or local stack
pnpm dev:scheduler                                             # a dev checkout: runs a pass at once, then every 5 minutes
```

Expect a `maintenance done` log line with each task's result and the job queue (`queue.waiting`, and `queue.oldestWaitSeconds`, which the "jobs are stuck" alert reads), or `maintenance skipped` if another pass holds the lease. In development the process can exit before that line prints: look for a new `lastScheduledScanAt` or `maintenanceLease.owner` instead.

## Debug it

- `db.reportSnapshots.find({organizationId: O}).sort({generatedAt:-1}).limit(3)`.
- Spend doesn't add up: compare the spend page total with a `creditUsageRecords` sum for the same dates (see 09).
- Background work not happening: `deploy/ops logs <env> scheduler --since 30m` should show `maintenance done` every interval. `db.maintenanceLease.findOne()` shows who holds the lease and until when.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 on generate or download | Missing `report.generate` or `report.export` | Change the role (see 05) |
| Every pass logs `maintenance skipped` | A pass died holding the lease | It expires 15 minutes after it was taken; then passes resume |
| Drift scans, webhook retries and refreshes all stopped | The scheduler isn't running, or exits on a settings check | `deploy/ops status <env>`, then its logs. In development, restart `pnpm dev:full` or run `pnpm dev:scheduler` |
| Old audit entries are missing | Retention purge | Expected; adjust retention if needed |

## Undo

Report snapshots can be generated again. Purged audit logs and case files can't be recovered.
