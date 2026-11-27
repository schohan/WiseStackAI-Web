# Module: Audit

## Responsibility

Records an immutable event log for every state-changing operation across the platform.

## Public API

No public routes — Audit is internal middleware. Read access is provided through other modules (Admin, Report).

| Function | Purpose |
| --- | --- |
| `writeAuditLog(entry)` | Appends an audit log entry after any state-changing operation |

Query access for audit logs is exposed via:

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/audit-logs` | List audit logs for an organization (paginated, filterable) |
| GET | `/api/orgs/:orgId/audit-logs/:id` | Get a single audit log entry |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `auditLogs` | Write (middleware), Read (via query endpoints) | Immutable event log |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Auth middleware | Provides `userId` for the actor field |
| Tenant Context middleware | Provides `organizationId` for scoping |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `audit.read` | Query audit logs |
| `audit.export` | Export audit logs (Enterprise tier) |

## Invariants

- Audit log entries are append-only. Application code cannot update or delete entries.
- Every state-changing API request generates an audit entry via post-handler middleware.
- Each entry captures: `timestamp`, `actor` (userId, type), `action`, `resourceType`, `resourceId`, `organizationId`, `before` state, `after` state, `metadata` (IP, userAgent, correlationId).
- Audit write failures are queued for retry — never silently dropped.
- Retention: plan defaults in weeks (free 1, starter 2, growth 4, business 12, enterprise 26). Superadmin may override per org via `settings.operational.auditLogRetentionWeeks`.
- TTL or archival is managed by scheduled cleanup jobs (planned; not yet implemented).

## Document Structure

```
{
  _id, organizationId,
  actor: { userId, type: "user" | "system" | "apikey" },
  action, resourceType, resourceId,
  before: {}, after: {},
  metadata: { ip, userAgent, correlationId },
  timestamp
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/audit/audit.schema.ts` | Interfaces for AuditLogEntry |
| `apps/control-plane/src/lib/modules/audit/audit.repository.ts` | Write-only data access + read queries for audit log |
| `apps/control-plane/src/lib/modules/audit/audit.service.ts` | Audit entry construction and write logic |
| `apps/control-plane/src/lib/middleware/audit.ts` | Post-handler middleware that captures before/after state |
| `apps/control-plane/src/pages/api/orgs/[orgId]/audit-logs/index.ts` | GET list endpoint |

## System Use Cases

- **SYS-12:** Initialize Audit Log Infrastructure
