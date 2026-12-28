# Module: Admin

## Purpose

Superadmin tools for running the platform: tenants, the model registry and its sources, platform jobs, feature releases, spend, logs and audit. None of it is a tenant feature.

## What it does

- Lists, provisions, edits, suspends and activates organizations. Provisioning goes through `OrganizationService` (org, billing account, default team, owner membership or invite).
- Per-tenant operational overrides: audit-log retention, legal hold, file retention, per-org feature flag overrides, API rate limit, maintenance window.
- Billing per tenant: plan change, credit grants, purchase history, credit spend. Cross-org spend ranking and provider cost totals on `/app/admin/spend`.
- Registry: staged models (promote, demote, compliance), inference models, discovery categories, provenance, provider connections (catalog sources), scoring profile and recompute, platform models (which model the platform itself uses per use case).
- Platform jobs (`/app/admin/jobs`): scheduled jobs such as registry refresh, with run-now and run history.
- Platform Ops (`/app/admin/ops`): eval runs, synthesis jobs, Quick Compare jobs and the worker `jobQueue`. See [platform-ops.md](../00-product/platform-ops.md); this page does not repeat it.
- Feature releases (`/app/admin/features`): global release mode per flag, with tenant allow-lists.
- Logs (`/app/admin/logs`): searches the app's log files by organization, user, request or job ID, request type, result, text and time. One row per request with the jobs it started, a chart over time, and each request's timeline. `lib/modules/admin/log-search.ts` reads the files on every search; `request-type.ts` says which type a route or job belongs to, so a new API area needs a line there (a test fails without it). Audit (`/app/admin/audit`): cross-org audit log.
- Example showcases (`/app/admin/examples`): generate and clear demo examples.
- Setup: `POST /api/admin/setup` runs migrations and seeds. With no users in the database it runs without auth (bootstrap).
- Assume-org: a superadmin can set an HttpOnly cookie that switches their org context. It is not impersonation and makes no DB change.

## Access

- Every API route calls `requireAuth`, then `requireSuperadmin(db, userId)` (`lib/middleware/rbac.ts`). The check looks for a `memberships` row with the `superadmin` role, with no org scope. It returns 403 `SUPERADMIN_REQUIRED`.
- `pages/api/admin/provenance/index.ts` uses `requireSuperadminOrNotFound` and returns 404 instead.
- `pages/api/admin/jobs/` routes share `authorizeJobs` from `pages/api/admin/jobs/index.ts`, which wraps the same check.
- Admin routes do not use RBAC permissions such as `system.configure`.
- Pages under `pages/app/admin/` redirect non-superadmins to `/app`.
- Browser calls to `/api/admin/*` must send `credentials: "include"`.

## Data

Admin owns no collection. It reads and writes other modules' data: `organizations`, `memberships`, `teams`, `users`, `sessions`, `billingAccounts`, `auditLogs`, `systemConfig`, `platformJobs`, `jobQueue`, `registryRefreshJobs`, `providerConnections`, `exampleShowcases`, and the registry collections.

## Routes

Folder: `pages/api/admin/`. Key routes:

| Route | Methods | Notes |
| --- | --- | --- |
| `organizations/`, `organizations/[orgId]/` | GET, POST, PUT | List, provision, detail, edit (name, settings, featureFlags) |
| `organizations/[orgId]/suspend`, `activate` | PUT | Tenant lifecycle |
| `organizations/[orgId]/operational` | PUT | Operational overrides listed above |
| `billing/[orgId]` | GET, PUT | Billing status, change plan |
| `billing/[orgId]/credits` | POST | Add, subtract or set credits, with a reason (`billing.credit_adjust` in the audit log) |
| `billing/[orgId]/commerce-events`, `billing/[orgId]/spend` | GET | Purchase history, credit spend for one org |
| `spend/organizations/`, `spend/providers` | GET | Cross-org spend ranking, provider cost totals |
| `config/`, `config/[key]` | GET, POST, PUT, DELETE | System config; see [system-config](./system-config.md) |
| `features/` | GET, PUT | Feature release modes |
| `jobs/`, `jobs/[jobId]/run`, `jobs/[jobId]/runs` | GET, POST, PATCH, DELETE | Platform jobs |
| `ops/` | GET, POST | Platform Ops; `ops/registry-refresh-jobs` POST starts a refresh for one `sourceId` |
| `registry/`, `provider-connections/`, `providers/[providerId]` | various | Registry and sources; see [provider-connections](./provider-connections.md) |
| `scoring/`, `platform-models/`, `provenance/`, `examples/`, `logs/`, `audit/` | various | As described above |
| `health`, `users/`, `models/` | GET, POST, PUT, DELETE | Counts, user list, raw model CRUD. No UI calls these |
| `setup` | POST | Migrations and seeds |

Assume-org lives in `pages/api/superadmin/` (`assume-org.ts`, `organizations/`).

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/admin/admin.service.ts` | Org list/detail, health, user list, migrations and seeds |
| `lib/modules/admin/admin-operational.service.ts` | Per-tenant operational overrides |
| `lib/modules/admin/feature-release.service.ts` | Feature release modes |
| `lib/modules/admin/ops.service.ts` | Platform Ops queries and cancel |
| `lib/modules/admin/log-file.ts` | Log file reader |
| `lib/modules/admin/control-plane-console.ts` | API console page (`/app/admin/api-console`) |
| `lib/modules/platform-jobs/` | Scheduled platform jobs |
| `lib/modules/platform-models/` | Platform model per use case |
| `lib/features/examples/` | Example showcases |
| `lib/middleware/rbac.ts` | `requireSuperadmin`, `requireSuperadminOrNotFound` |
| `components/admin/` | Admin UI (TenantList, TenantDetail, AdminModelRegistry, AdminSpendPage, ...) |

`/app/admin/providers` only redirects to `/app/admin/registry?tab=sources`.

## Not built

- User impersonation (assume-org switches org context only).
- A read-only assume mode.
- Invite or revoke superadmins from the UI.
- Uptime and latency metrics in health (it returns counts and a 24h count of `*.error`/`*_failed` audit actions).
