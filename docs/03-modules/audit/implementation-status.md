# Module: Audit -- Implementation Status

## Overview

The audit module provides schema, repository, and helper utilities for appending immutable audit log entries. Services manually call the audit repository after state-changing operations. No public read API exists; audit logs are written but not exposed via dedicated endpoints.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Schema**: Full `AuditLogEntry` and `CreateAuditLogInput` interfaces with `AuditActor`, `AuditMetadata`, and 50+ typed `AuditAction` constants (auth, org, team, member, project, preset, dataset, evaluation, recommendation, compliance, billing, apikey, model, system, role, user)
- **Repository**: `log()` inserts entries with server-generated timestamp; `findByOrg()` queries by org with date range, action, and actor filters; `findByResource()` queries by resource type and ID
- **Helper**: `createAuditEntry()` builds `CreateAuditLogInput` from params, extracts IP from `x-forwarded-for` / `x-real-ip`, and generates `correlationId` via `randomUUID()`
- **Middleware**: `logAudit(db, entry)` thin wrapper that instantiates `AuditLogRepository` and calls `log()`
- **Collection & indexes**: `auditLogs` collection created in migration; compound index `(organizationId, timestamp)` for query performance
- **Write integration**: 12 services and 6 API routes write audit entries for org, team, project, preset, dataset, evaluation, recommendation, membership, invite, api-key, model-registry, system-config, and billing operations
- **Read integration**: `admin.service.ts` reads `auditLogs` for `getPlatformHealth()` (recent error count)
- **RBAC**: `audit.read` and `audit.export` permissions defined in RBAC schema; `org_admin`, `org_member`, `viewer` have `audit.read`

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
| --- | --- | --- | --- | --- |
| — | — | — | — | **No public audit routes exist.** The design spec defines `GET /api/orgs/:orgId/audit-logs` and `GET /api/orgs/:orgId/audit-logs/:id`, but these are not implemented. |

## Code Structure

| File | Lines | Purpose |
| --- | --- | --- |
| `apps/control-plane/src/lib/modules/audit/audit.schema.ts` | 152 | Interfaces, `AUDIT_LOGS_COLLECTION`, `AUDIT_ACTIONS`, `AuditLogQueryOptions` |
| `apps/control-plane/src/lib/modules/audit/audit.repository.ts` | 73 | `AuditLogRepository` with `log()`, `findByOrg()`, `findByResource()` |
| `apps/control-plane/src/lib/modules/audit/audit.helper.ts` | 49 | `createAuditEntry()` for building entries from request context |
| `apps/control-plane/src/lib/middleware/audit.ts` | 14 | `logAudit(db, entry)` wrapper for repository write |

## Supported Workflows

- **Write flow**: Services and API routes call `auditRepo.log(createAuditEntry(...))` or `logAudit(db, createAuditEntry(...))` after mutations. Entries are stored with timestamp, actor, action, resourceType, resourceId, before/after, and metadata (IP, userAgent, correlationId).
- **Admin health**: Superadmin dashboard uses `getPlatformHealth()` which counts recent error-like audit entries (action matching `\.error$|_failed$`) from the last 24 hours.
- **Read flow**: No end-to-end user flow for viewing or exporting audit logs. `findByOrg()` and `findByResource()` exist in the repository but are not exposed via API.

## Gaps: Design vs Implementation

| Design (module-context.md) | Implementation Gap |
| --- | --- |
| `writeAuditLog(entry)` | Implemented as `logAudit()` / `repo.log()` — no dedicated `writeAuditLog` export |
| `GET /api/orgs/:orgId/audit-logs` (list, paginated, filterable) | **Not implemented** — no API route |
| `GET /api/orgs/:orgId/audit-logs/:id` (single entry) | **Not implemented** — no API route |
| `audit.service.ts` — "Audit entry construction and write logic" | **Not present** — logic split across `audit.helper.ts` and `audit.repository.ts` |
| Post-handler middleware that captures before/after state | **Not implemented** — no automatic middleware; each service manually logs after operations |
| Audit write failures queued for retry | **Not implemented** — writes are fire-and-forget; no retry queue |
| Retention: 3 years (Enterprise), 1 year (other tiers) | **Partial** — plan defaults now weeks (1/2/4/12/26) with superadmin override; **no TTL/cleanup job yet** |
| `audit.export` (Enterprise tier) | **Not implemented** — no export endpoint or logic |
| Permission checks on read endpoints | N/A — read endpoints do not exist |

## Integration Points

| Consumer | Usage |
| --- | --- |
| `billing.service.ts` | Logs `billing.tier_change`, `billing.addon_enable`, `billing.addon_cancel` |
| `evaluation.service.ts` | Logs `evaluation.create`, `evaluation.run`, `evaluation.complete`, `evaluation.cancel`, `evaluation.share`, `evaluation.export` |
| `golden-dataset.service.ts` | Logs `dataset.create`, `dataset.update`, `dataset.delete` |
| `recommendation.service.ts` | Logs `recommendation.generate`, `recommendation.select` |
| `organization.service.ts` | Logs `org.create`, `org.update`, `org.suspend`, `org.deactivate` |
| `membership.service.ts` | Logs `member.invite`, `member.accept`, `member.role_change`, `member.remove` |
| `invite.service.ts` | Logs `member.invite`, `member.accept` |
| `preset.service.ts` | Logs `preset.create`, `preset.update`, `preset.delete` |
| `model-registry.service.ts` | Logs `model.create`, `model.update`, `model.deprecate` |
| `api-key.service.ts` | Logs `apikey.create`, `apikey.revoke` |
| `system-config.service.ts` | Logs `system.config_update` |
| `project.service.ts` | Logs `project.create`, `project.update`, `project.delete` |
| `team.service.ts` | Logs `team.create`, `team.update`, `team.delete` |
| `admin.service.ts` | Reads `auditLogs` for `getPlatformHealth()` (recent error count) |
| API routes: `billing/subscription/*`, `billing/add-ons/drift/*`, `admin/setup` | Use `logAudit()` + `createAuditEntry()` for billing and setup events |
| Seeds: `002-superadmin.ts`, `reset-superadmin-password.core.ts` | Direct `insertOne` into `auditLogs` for bootstrap/password-reset (bypass typed schema) |

## Enhancement Context

- **Document structure** matches design: `_id`, `organizationId`, `actor`, `action`, `resourceType`, `resourceId`, `before`, `after`, `metadata`, `timestamp`.
- **Seeds** use raw `insertOne` with actions like `superadmin.bootstrap` that are not in `AUDIT_ACTIONS`; metadata may omit `correlationId`.
- **No `findById`** in repository — single-entry fetch would require adding a method or using `findByOrg` + filter.
- **SYS-12 (Initialize Audit Log Infrastructure)** is partially satisfied: collection and indexes exist, write path is used across services, but automatic middleware, read API, retention, and retry are missing.
