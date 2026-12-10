# Runbook: Reporting, spend and scheduled maintenance

## What and when

Org admins generate reports (cost planning, decision audit, compliance conformity) and download them as JSON or CSV. Spend pages show where credits went. A maintenance endpoint, called on a schedule, runs the background jobs. Reports need `report.generate` and `report.export`.

## Code path

1. Reports UI: `apps/control-plane/src/pages/app/settings/reports.astro`.
2. Generate: `apps/control-plane/src/pages/api/orgs/[orgId]/reports/index.ts` (POST) → `ReportService.generate` in `apps/control-plane/src/lib/modules/report/report.service.ts`. It stores a snapshot (`buildPayload`); types are in `apps/control-plane/src/lib/modules/report/report.schema.ts`.
3. Download: `apps/control-plane/src/pages/api/orgs/[orgId]/reports/[reportId]/download.ts`.
4. Spend: org page `apps/control-plane/src/pages/app/spend.astro`, platform page `apps/control-plane/src/pages/app/admin/spend.astro`. Both read `creditUsageRecords` through `apps/control-plane/src/lib/features/spend/workflows/reporting/credit-spend.service.ts`.
5. Maintenance: a cron calls `apps/control-plane/src/pages/api/internal/maintenance.ts` (POST with `Authorization: Bearer $MAINTENANCE_WORKER_SECRET`). Each call runs:
   - `runDueDriftScans` (see 13)
   - `reconcileStaleExecutionJobs` (stuck runs; see 08)
   - `runDuePlatformJobs` (registry refreshes)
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

## Settings

`MAINTENANCE_WORKER_SECRET` (required; the endpoint refuses calls without it). Audit and case-file retention settings. The cron's frequency (every few minutes is typical).

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/report apps/control-plane/src/lib/features/spend apps/control-plane/src/test/modules/platform-jobs apps/control-plane/src/test/modules/webhook`.
- E2E: `pnpm test:e2e engineering-leader.spec.ts finance-user.spec.ts`.
- Manual maintenance run:

```bash
curl -X POST -H "Authorization: Bearer $MAINTENANCE_WORKER_SECRET" localhost:4321/api/internal/maintenance
```

## Debug it

- `db.reportSnapshots.find({organizationId: O}).sort({generatedAt:-1}).limit(3)`.
- Spend doesn't add up: compare the spend page total with a `creditUsageRecords` sum for the same dates (see 09).
- Background work not happening: check the cron is calling maintenance, and that its responses are 200.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 on generate or download | Missing `report.generate` or `report.export` | Change the role (see 05) |
| Maintenance returns 401 | Secret missing or wrong | Set `MAINTENANCE_WORKER_SECRET` on both sides |
| Drift scans, webhook retries and refreshes all stopped | The cron isn't running | Restart or redeploy the scheduler |
| Old audit entries are missing | Retention purge | Expected; adjust retention if needed |

## Undo

Report snapshots can be generated again. Purged audit logs and case files can't be recovered.
