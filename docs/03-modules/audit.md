# Module: Audit

## Purpose

An append-only log of state changes per organization, readable and exportable by the org and by superadmins, and purged on a per-org retention schedule.

## What it does

- Services and routes write entries with `createAuditEntry(...)` and `AuditLogRepository.log(...)` (or the `logAudit` wrapper in `lib/middleware/audit.ts`). There is no automatic middleware: each write path logs its own action. Writes are plain inserts with no retry.
- An entry holds `organizationId`, `actor` (`userId`, `type`: `user`, `system` or `apikey`), `action`, `resourceType`, `resourceId`, `before`, `after`, `metadata` (IP, user agent, `correlationId`) and a server `timestamp`. Allowed actions are `AUDIT_ACTIONS` in `audit.schema.ts`.
- API-key calls write `apikey.use` (see [api-key](./api-key.md)).
- Org list and export redact secret-like keys (password, token, api key, ...) and dataset content (samples, inputs, expected outputs) in `before`/`after` (`redactAuditEntry`).
- Filters: `from`, `to`, `action`, `actorId`, `resourceType`, `projectId` (the project and its benchmarks).
- Export is CSV or JSON (`format=csv|json`), up to `AUDIT_EXPORT_MAX` (50,000) rows. CSV cells are guarded against spreadsheet formulas. The export itself is logged as `audit.export`.
- UI: org audit lives on **Settings → Governance** (`pages/app/settings/governance.astro`, `components/governance/GovernanceDashboard.svelte`). The superadmin view is `/app/admin/audit` (`components/admin/AdminAuditView.svelte`).

## Retention

`purgeExpiredAuditLogs` (`lib/modules/audit/audit-retention.ts`) runs in the maintenance pass (`lib/modules/maintenance/maintenance.ts`). For each org it deletes entries older than the retention period and writes an `audit.purge` tombstone (count and period). Tombstones are never purged. Orgs on legal hold are skipped.

Retention is `resolveAuditLogRetentionWeeks` in `lib/modules/organization/organization.schema.ts`: a plan default (`DEFAULT_AUDIT_LOG_RETENTION_WEEKS`), a superadmin override (`settings.operational.auditLogRetentionWeeks`), and a 52-week floor for Enterprise. Superadmins set the override and legal hold on the tenant page (see [admin](./admin.md)).

## Access

| Route | Check |
| --- | --- |
| `GET /api/orgs/[orgId]/audit` | `requirePermission(..., "audit.read")` |
| `GET /api/orgs/[orgId]/audit/export` | `requirePermission(..., "audit.export")` |
| `GET /api/admin/audit` | `requireSuperadmin`; any org via `organizationId`, adds actor emails; payloads are not redacted |

Which roles hold `audit.read` and `audit.export` is in the generated [permission inventory](./rbac/permission-and-flag-inventory.md).

## Data

`auditLogs`, indexed on `(organizationId, timestamp)`.

## Routes

- `pages/api/orgs/[orgId]/audit/index.ts`: list, `limit` up to 100. `total` is `offset + entries.length`, not a full count; use `hasMore`.
- `pages/api/orgs/[orgId]/audit/export.ts`: export.
- `pages/api/admin/audit/index.ts`: superadmin list.

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/audit/audit.schema.ts` | Entry types, `AUDIT_ACTIONS`, `AUDIT_LOGS_COLLECTION` |
| `lib/modules/audit/audit.helper.ts` | `createAuditEntry` (IP, user agent, correlation id) |
| `lib/modules/audit/audit.repository.ts` | `log`, `findByOrg`, `findByResource`, `findForAdmin` |
| `lib/modules/audit/audit-query.ts` | Query parsing, redaction, CSV, `AUDIT_EXPORT_MAX` |
| `lib/modules/audit/audit-actor.ts` | Actor email lookup |
| `lib/modules/audit/audit-retention.ts` | Retention purge |
| `lib/middleware/audit.ts` | `logAudit` wrapper |

## Not built

- Automatic before/after capture in middleware.
- Retry for failed audit writes.
- A single-entry read route.
