# Runbook: Reporting, spend and scheduled maintenance

## What and when

Org admins generate reports (cost planning, decision audit, compliance conformity) and download them as JSON or CSV. Spend pages show where credits went. A maintenance pass, run on a schedule by the `scheduler` container, does the periodic work. Reports need `report.generate` and `report.export`.

## Code path

1. Reports UI: `apps/control-plane/src/pages/app/settings/reports.astro`.
2. Generate: `apps/control-plane/src/pages/api/orgs/[orgId]/reports/index.ts` (POST) → `ReportService.generate` in `apps/control-plane/src/lib/modules/report/report.service.ts`. It stores a snapshot (`buildPayload`); types are in `apps/control-plane/src/lib/modules/report/report.schema.ts`.
3. Download: `apps/control-plane/src/pages/api/orgs/[orgId]/reports/[reportId]/download.ts`.
4. Spend: org page `apps/control-plane/src/pages/app/spend.astro`, platform page `apps/control-plane/src/pages/app/admin/spend.astro`. Both read `creditUsageRecords` through `apps/control-plane/src/lib/features/spend/workflows/reporting/credit-spend.service.ts`.
5. Maintenance: the image command `main.mjs maintenance` (`apps/control-plane/src/runtime/main.ts`) calls `runMaintenance` in `apps/control-plane/src/lib/modules/maintenance/maintenance.ts`. The `scheduler` service in `deploy/compose.yaml` runs it every `MAINTENANCE_INTERVAL_SECONDS` (300); on a managed platform, a scheduled task runs the same command. A lease in `maintenanceLease` (15 minutes, freed when the pass ends) lets only one pass run at a time, so overlapping schedules are safe. Each pass runs:
   - `runDueDriftScans` (see 13)
   - `reconcileStaleExecutionJobs` (stuck runs; see 08)
   - `runDuePlatformJobs` (queues due registry refreshes; a worker runs them, see `docs/features/model-ingestion/ops.md`)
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

Audit and case-file retention settings. `MAINTENANCE_INTERVAL_SECONDS` on the scheduler (default 300). The command needs the same database settings as the app (`main.mjs check-env maintenance` lists any that are missing).

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/report apps/control-plane/src/lib/features/spend apps/control-plane/src/test/modules/platform-jobs apps/control-plane/src/test/modules/webhook apps/control-plane/src/lib/modules/maintenance`.
- E2E: `pnpm test:e2e engineering-leader.spec.ts finance-user.spec.ts`.
- Manual maintenance run:

```bash
deploy/ops maintenance <env>                                   # a deployed or local stack
pnpm build && node apps/control-plane/dist/runtime/main.mjs maintenance   # a dev checkout
```

Expect a `maintenance done` log line with each task's result, or `maintenance skipped` if another pass holds the lease.

## Debug it

- `db.reportSnapshots.find({organizationId: O}).sort({generatedAt:-1}).limit(3)`.
- Spend doesn't add up: compare the spend page total with a `creditUsageRecords` sum for the same dates (see 09).
- Background work not happening: `deploy/ops logs <env> scheduler --since 30m` should show `maintenance done` every interval. `db.maintenanceLease.findOne()` shows who holds the lease and until when.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 on generate or download | Missing `report.generate` or `report.export` | Change the role (see 05) |
| Every pass logs `maintenance skipped` | A pass died holding the lease | It expires 15 minutes after it was taken; then passes resume |
| Drift scans, webhook retries and refreshes all stopped | The scheduler isn't running, or exits on a settings check | `deploy/ops status <env>`, then its logs |
| Old audit entries are missing | Retention purge | Expected; adjust retention if needed |

## Undo

Report snapshots can be generated again. Purged audit logs and case files can't be recovered.
