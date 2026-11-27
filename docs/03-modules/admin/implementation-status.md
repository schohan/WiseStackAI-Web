# Module: Admin -- Implementation Status

## Overview

The Admin module provides superadmin operations for tenant management, platform health monitoring, migrations/seeds, global model registry management, system configuration, and billing oversight. Organization provisioning follows the SYS-5 flow (org, billing account, default team, admin invite/membership). Paths use `/api/admin/organizations` (not `/api/admin/orgs` as in the design spec).

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Organization listing**: Paginated list with search, status, plan, member count, billing status
- **Organization detail**: Single org with member/team counts and billing data
- **Organization provisioning**: POST create with name, slug, plan, ownerEmail; delegates to OrganizationService (creates org, billing account, default team, owner membership or invite)
- **Platform health**: Total orgs, users, active sessions, recent errors (24h)
- **Setup**: POST runs migrations and seeds; bootstrap mode (no users) skips auth; otherwise requires superadmin
- **Global model registry**: POST create model, PUT update model, DELETE deprecate model (superadmin only)
- **System config**: GET list (with scope filter), POST create, GET by key, PUT update (superadmin only)
- **Billing**: GET org billing status, PUT change org plan (superadmin only)
- **Assume-org (superadmin)**: POST `/api/superadmin/assume-org` sets/clears assumed-org cookie for tenant context switching; GET `/api/superadmin/organizations` lists orgs for dropdown
- **Platform Ops**: `/app/admin/ops` — overview, eval runs, synthesis jobs, execution-plane live queue, registry refresh (see [platform-ops.md](../../00-product/platform-ops.md))

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/admin/health` | Yes | superadmin | Platform health (orgs, users, sessions, recent errors) |
| POST | `/api/admin/setup` | Yes* | superadmin* | Run migrations + seeds (*bootstrap: no auth if no users) |
| GET | `/api/admin/organizations` | Yes | superadmin | List orgs (limit, offset, search) |
| POST | `/api/admin/organizations` | Yes | superadmin | Provision org (SYS-5 flow) |
| GET | `/api/admin/organizations/[orgId]` | Yes | superadmin | Org detail with billing |
| PUT | `/api/admin/organizations/[orgId]` | Yes | superadmin | Update org (name, settings, featureFlags) |
| PUT | `/api/admin/organizations/[orgId]/suspend` | Yes | superadmin | Suspend organization |
| PUT | `/api/admin/organizations/[orgId]/activate` | Yes | superadmin | Activate organization |
| GET | `/api/admin/orgs` | Yes | superadmin | Alias: list orgs (same as organizations) |
| POST | `/api/admin/orgs` | Yes | superadmin | Alias: provision org |
| GET | `/api/admin/orgs/[orgId]` | Yes | superadmin | Alias: org detail |
| PUT | `/api/admin/orgs/[orgId]` | Yes | superadmin | Alias: update org |
| PUT | `/api/admin/orgs/[orgId]/suspend` | Yes | superadmin | Alias: suspend |
| PUT | `/api/admin/orgs/[orgId]/activate` | Yes | superadmin | Alias: activate |
| GET | `/api/admin/users` | Yes | superadmin | List all users (limit, offset, search) |
| POST | `/api/admin/models` | Yes | superadmin | Create model in global registry |
| PUT | `/api/admin/models/[modelId]` | Yes | superadmin | Update model |
| DELETE | `/api/admin/models/[modelId]` | Yes | superadmin | Deprecate model |
| GET | `/api/admin/config` | Yes | superadmin | List config entries (scope filter) |
| POST | `/api/admin/config` | Yes | superadmin | Create config entry |
| GET | `/api/admin/config/[key]` | Yes | superadmin | Get config by key |
| PUT | `/api/admin/config/[key]` | Yes | superadmin | Update config by key |
| DELETE | `/api/admin/config/[key]` | Yes | superadmin | Delete config entry (query: scope, scopeId for tier/org) |
| GET | `/api/admin/billing/[orgId]` | Yes | superadmin | Get org billing status |
| PUT | `/api/admin/billing/[orgId]` | Yes | superadmin | Change org plan |
| POST | `/api/admin/billing/[orgId]/credits` | Yes | superadmin | Add credits to tenant (admin_grant; promotions/trials) |
| GET | `/api/admin/audit` | Yes | superadmin | List audit log (organizationId, from, to, action, limit, offset) |
| GET | `/api/admin/ops/overview` | Yes | superadmin | Ops overview (eval/synthesis/registry + EP health) |
| GET | `/api/admin/ops/eval-runs` | Yes | superadmin | Paginated eval runs |
| GET | `/api/admin/ops/eval-runs/:runId` | Yes | superadmin | Eval detail |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Yes | superadmin | Cancel eval |
| GET | `/api/admin/ops/synthesis-jobs` | Yes | superadmin | Paginated synthesis jobs |
| GET | `/api/admin/ops/synthesis-jobs/:jobId` | Yes | superadmin | Synthesis detail |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Yes | superadmin | Cancel synthesis |
| GET | `/api/admin/ops/execution-plane/jobs` | Yes | superadmin | Live EP queues |
| GET | `/api/admin/ops/execution-plane/evals/:jobId` | Yes | superadmin | Live eval job |
| GET | `/api/admin/ops/execution-plane/synthesis/:jobId` | Yes | superadmin | Live synthesis job |
| GET | `/api/admin/ops/registry-refresh-jobs` | Yes | superadmin | List registry refresh |
| GET | `/api/admin/jobs` | Yes | superadmin | List platform jobs |
| POST | `/api/admin/jobs` | Yes | superadmin | Create a scheduled job |
| GET | `/api/admin/jobs/:jobId` | Yes | superadmin | Job detail |
| PATCH | `/api/admin/jobs/:jobId` | Yes | superadmin | Update a job |
| DELETE | `/api/admin/jobs/:jobId` | Yes | superadmin | Delete a job with no active run |
| POST | `/api/admin/jobs/:jobId/run` | Yes | superadmin | Run a job now |
| GET | `/api/admin/jobs/:jobId/runs` | Yes | superadmin | Runs for a job |
| POST | `/api/admin/ops/registry-refresh-jobs` | Yes | superadmin | Retired; create the job under Jobs |
| GET | `/api/admin/ops/registry-refresh-jobs/:jobId` | Yes | superadmin | Registry refresh detail |
| POST | `/api/admin/ops/registry-refresh-jobs/:jobId` | Yes | superadmin | Cancel registry refresh |
| POST | `/api/superadmin/assume-org` | Yes | superadmin | Set/clear assumed-org cookie |
| GET | `/api/superadmin/organizations` | Yes | superadmin | List orgs for assume-org dropdown |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/admin/admin.service.ts` | listOrganizations, getOrganizationDetail, getPlatformHealth, listUsers, runAllMigrations, runAllSeeds (plan not tier in list/detail) |
| `apps/control-plane/src/pages/api/admin/health.ts` | GET platform health |
| `apps/control-plane/src/pages/api/admin/setup.ts` | POST migrations + seeds |
| `apps/control-plane/src/pages/api/admin/organizations/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/admin/organizations/[orgId]/index.ts` | GET detail, PUT update |
| `apps/control-plane/src/pages/api/admin/organizations/[orgId]/suspend.ts` | PUT suspend |
| `apps/control-plane/src/pages/api/admin/organizations/[orgId]/activate.ts` | PUT activate |
| `apps/control-plane/src/pages/api/admin/orgs/index.ts` | Alias: GET list, POST create |
| `apps/control-plane/src/pages/api/admin/orgs/[orgId]/index.ts` | Alias: GET detail, PUT update |
| `apps/control-plane/src/pages/api/admin/orgs/[orgId]/suspend.ts` | Alias: PUT suspend |
| `apps/control-plane/src/pages/api/admin/orgs/[orgId]/activate.ts` | Alias: PUT activate |
| `apps/control-plane/src/pages/api/admin/users/index.ts` | GET list users (paginated, search) |
| `apps/control-plane/src/pages/api/admin/models/index.ts` | POST create model |
| `apps/control-plane/src/pages/api/admin/models/[modelId].ts` | PUT update, DELETE deprecate |
| `apps/control-plane/src/pages/api/admin/config/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/admin/config/[key].ts` | GET by key, PUT update, DELETE (scope/scopeId query) |
| `apps/control-plane/src/pages/api/admin/billing/[orgId].ts` | GET billing, PUT change plan |
| `apps/control-plane/src/pages/api/admin/billing/[orgId]/credits.ts` | POST add credits (admin_grant) |
| `apps/control-plane/src/pages/api/admin/audit/index.ts` | GET audit log (paginated, filterable) |
| `apps/control-plane/src/lib/modules/admin/ops.service.ts` | Platform Ops queries + EP admin client |
| `apps/control-plane/src/pages/api/admin/ops/overview.ts` | GET ops overview |
| `apps/control-plane/src/pages/api/admin/ops/eval-runs/index.ts` | GET eval runs |
| `apps/control-plane/src/pages/api/admin/ops/eval-runs/[runId].ts` | GET detail, POST cancel |
| `apps/control-plane/src/pages/api/admin/ops/synthesis-jobs/index.ts` | GET synthesis jobs |
| `apps/control-plane/src/pages/api/admin/ops/synthesis-jobs/[jobId].ts` | GET detail, POST cancel |
| `apps/control-plane/src/pages/api/admin/ops/execution-plane/jobs.ts` | GET live queues |
| `apps/control-plane/src/pages/api/admin/ops/execution-plane/evals/[jobId].ts` | GET live eval |
| `apps/control-plane/src/pages/api/admin/ops/execution-plane/synthesis/[jobId].ts` | GET live synthesis |
| `apps/control-plane/src/pages/api/admin/ops/registry-refresh-jobs/index.ts` | GET list, POST trigger |
| `apps/control-plane/src/pages/api/admin/ops/registry-refresh-jobs/[jobId].ts` | GET detail, POST cancel |
| `apps/control-plane/src/pages/app/admin/ops.astro` | Platform Ops page |
| `apps/control-plane/src/pages/api/superadmin/assume-org.ts` | POST set/clear assumed org |
| `apps/control-plane/src/pages/api/superadmin/organizations/index.ts` | GET org list for assume-org |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|-------|
| **1.1 Provision a New Customer Organization** | Supported | POST `/api/admin/organizations` or `/api/admin/orgs` with name, slug, plan, ownerEmail; SYS-5 flow (org, billing, default team, invite/membership) |
| **1.2 Manage tenant from detail page** | Supported | TenantDetail UI: Edit (name, plan), Activate, Suspend, Add credits; POST `/api/admin/billing/[orgId]/credits` for admin_grant credits |
| **1.3 Suspend or Deactivate a Tenant** | Supported | PUT `/api/admin/organizations/[orgId]/suspend`, PUT `/api/admin/organizations/[orgId]/activate` (and `/api/admin/orgs/...` aliases); OrganizationService.suspendOrganization and activateOrganization |
| **2.1 Add or Update Provider/Model in Global Registry** | Partially supported | Create/update/deprecate models via admin APIs; no provider CRUD; no UI |
| **3.1 Monitor Platform Health** | Supported | GET `/api/admin/health` returns orgs, users, sessions, recent errors |
| **3.2 Platform Ops (UC-0.6)** | Supported | `/app/admin/ops`: eval runs, synthesis jobs, execution-plane queue, registry refresh; detail + cancel |
| **4.1 Manage Billing and Subscriptions** | Partially supported | GET/PUT billing per org; no cross-org billing dashboard |
| **5.1 Assume Role to View or Manage Content** | Partially supported | Assume-org (org context) implemented; user-level impersonation not implemented |
| **5.2 Read-Only Assume** | Partially supported | Same assume-org mechanism; no explicit read-only mode |
| **6.1 View audit data for tenants** | Supported | GET `/api/admin/audit`; Admin Audit page with tenant/date filters and pagination |
| **6.2 Manage System-Level Users and Access** | Partially supported | GET `/api/admin/users` lists all users (paginated, search); no invite/revoke superadmin flows |

## Gaps: Design vs Implementation

From `module-context.md`:

| Design Spec | Implementation | Status |
|-------------|----------------|--------|
| `GET /api/admin/orgs` | `GET /api/admin/organizations` and `GET /api/admin/orgs` | Both paths supported (alias) |
| `PUT /api/admin/orgs/:orgId` | PUT `/api/admin/organizations/[orgId]` and `/api/admin/orgs/[orgId]` | Implemented |
| `PUT /api/admin/orgs/:orgId/suspend` | PUT `/api/admin/organizations/[orgId]/suspend` and orgs alias | Implemented |
| `PUT /api/admin/orgs/:orgId/activate` | PUT `/api/admin/organizations/[orgId]/activate` and orgs alias | Implemented |
| `GET /api/admin/users` | GET `/api/admin/users` | Implemented (paginated, search) |
| `POST /api/admin/impersonate/:userId` | — | Not implemented (Future Enhancement; assume-org is org-level only) |
| Key files: `orgs/index.ts`, `orgs/[orgId].ts` | `organizations/` and `orgs/` | Both exist; orgs mirrors organizations |
| `DELETE /api/admin/config/:key` (per system-config module) | DELETE in `config/[key].ts` (scope + scopeId query params) | Implemented |

Remaining gaps:

- **Impersonation invariant**: Design requires "Impersonation creates a separate session that is clearly marked as impersonated in audit logs" — assume-org uses a cookie, not a full impersonation session; no user-level impersonation (explicitly deferred).
- **Uptime/latency**: Health returns counts and recent errors; design mentions "uptime, error rates" — no uptime or latency metrics.

## Integration Points

| Module | Integration |
|--------|-------------|
| **Organization** | Delegates create/update/suspend to OrganizationService; admin.service provides list/detail |
| **Billing** | BillingService used for GET/PUT billing per org; admin list includes billingStatus from billingAccounts |
| **Model Registry** | ModelRegistryService used for create/update/deprecate models |
| **System Config** | SystemConfigService used for config CRUD |
| **Auth** | requireAuth + requireSuperadmin on all admin routes; AUTH_COLLECTIONS for users/sessions |
| **Audit** | Audit entries via createAuditEntry; setup, org lifecycle, config, model, billing changes logged where services support it |
| **Migration/Seeds** | admin.service.runAllMigrations, runAllSeeds; migration001InitSchema, seed001Rbac, seed002Superadmin |

## Enhancement Context

- **Path naming**: Design uses `/api/admin/orgs`; implementation provides both `/api/admin/organizations` and `/api/admin/orgs` (alias routes). Both paths supported.
- **Tier vs plan**: admin.service now reads `org.plan` and exposes `plan` in list/detail responses (organization documents use `plan`).
- **Superadmin check**: All admin routes use `requireSuperadmin(db, session.user.id)` which checks for a membership with `superadmin` role (no org scope).
- **Setup bootstrap**: When no users exist, setup runs without auth; otherwise requires superadmin.
- **Config DELETE**: DELETE by key implemented in config/[key].ts (query params: scope required, scopeId for tier/org); SystemConfigService.deleteConfig with audit.
- **Client access**: Admin API calls from the browser require the session cookie. All `fetch()` calls to `/api/admin/*` and `/api/superadmin/*` must use `credentials: "include"` so the request sends cookies; otherwise `requireAuth` returns 401 Unauthorized. Admin Audit page and TenantDetail (and any other admin UI) use `credentials: "include"` for all admin fetches.

## Future enhancements
- **Assume-org vs impersonate**: Assume-org switches org context for the current superadmin session. User impersonation would create a separate session as another user — not implemented.