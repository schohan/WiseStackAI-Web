# Module: Admin

## Responsibility

Provides superadmin operations for tenant management, platform health monitoring, **Platform Ops** (eval runs, synthesis jobs, Quick Compare jobs, the worker job queue, registry refresh), support tools, and global registry management. Registry refresh and provider connections are the [model ingestion](../../features/model-ingestion/README.md) feature.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/organizations` | List all organizations with status, plan, and usage summary |
| GET | `/api/admin/organizations/:orgId` | Get detailed organization info (billing, usage, members) |
| POST | `/api/admin/organizations` | Provision a new organization (triggers SYS-5 flow) |
| PUT | `/api/admin/organizations/:orgId` | Update organization settings, plan, or status |
| PUT | `/api/admin/organizations/:orgId/suspend` | Suspend an organization |
| PUT | `/api/admin/organizations/:orgId/activate` | Reactivate a suspended organization |
| GET | `/api/admin/health` | Platform health dashboard data (uptime, error rates, active tenants) |
| GET | `/api/admin/users` | List all users across the platform |
| GET | `/api/admin/ops/overview` | Platform Ops overview (eval/synthesis/Quick Compare/registry counts + worker queue health) |
| GET | `/api/admin/ops/eval-runs` | Cross-tenant eval runs |
| GET | `/api/admin/ops/eval-runs/:runId` | Eval run detail, with its queue job |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Cancel the run's queue job |
| GET | `/api/admin/ops/synthesis-jobs` | Cross-tenant golden synthesis jobs |
| GET | `/api/admin/ops/synthesis-jobs/:jobId` | Synthesis job detail, with its queue job |
| POST | `/api/admin/ops/synthesis-jobs/:jobId?action=cancel` | Cancel the synthesis queue job |
| GET | `/api/admin/ops/quick-compare-jobs` | Cross-tenant Quick Compare jobs |
| GET | `/api/admin/ops/quick-compare-jobs/:jobId` | Quick Compare job detail |
| POST | `/api/admin/ops/quick-compare-jobs/:jobId` | Cancel a Quick Compare job |
| GET | `/api/admin/ops/queue-jobs` | Jobs in the worker queue (`jobQueue`), filterable by type and status |
| GET | `/api/admin/ops/registry-refresh-jobs` | List registry refresh jobs |
| POST | `/api/admin/ops/registry-refresh-jobs` | Trigger registry refresh |
| GET | `/api/admin/ops/registry-refresh-jobs/:jobId` | Registry refresh detail |
| POST | `/api/admin/ops/registry-refresh-jobs/:jobId` | Cancel registry refresh |
| POST | `/api/admin/impersonate/:userId` | Impersonate a user for support purposes |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `organizations` | Read/Write | Tenant listing and management |
| `users` | Read | User listing and support lookup |
| `billingAccounts` | Read | Usage and billing status per org |
| `auditLogs` | Read | Platform-wide audit trail |
| `systemConfig` | Read | Feature flags and settings |
| `benchmarks` | Read | Platform Ops eval runs |
| `goldenSynthesisJobs` | Read | Platform Ops synthesis jobs |
| `registryRefreshJobs` | Read/Write | Registry ingest jobs |
| `jobQueue` | Read/Write | Worker queue: job state, leases, cancel flags |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Organization module | Delegates tenant provisioning logic |
| Billing module | Reads billing/usage data |
| Audit module | Writes admin action audit entries |
| Auth module | Impersonation session management |
| Golden synthesis / Benchmark / Quick Compare | Platform Ops reads their records |
| Job queue | Platform Ops lists queue jobs and cancels by setting the job's cancel flag |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `system.configure` | All admin operations (superadmin-only) |
| `org.create` | Provision new organization |
| `org.manage` | Update/suspend/activate organizations |

## Invariants

- All admin routes require the `superadmin` role.
- Impersonation creates a separate session that is clearly marked as impersonated in audit logs.
- Organization provisioning follows the full SYS-5 flow (creates org, billing account, default team, and admin invite/membership).
- Admin operations are always recorded in the audit log, including the superadmin actor.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/admin/admin.service.ts` | Platform admin business logic |
| `apps/control-plane/src/lib/modules/admin/ops.service.ts` | Platform Ops: cross-tenant jobs, queue health and cancel |
| `apps/control-plane/src/pages/api/admin/organizations/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/admin/organizations/[orgId]/index.ts` | GET detail, PUT update |
| `apps/control-plane/src/pages/api/admin/health.ts` | Platform health endpoint |
| `apps/control-plane/src/pages/api/admin/ops/*` | Platform Ops APIs |
| `apps/control-plane/src/pages/app/admin/ops.astro` | Platform Ops page |
| `apps/control-plane/src/components/admin/ops/AdminOpsShell.svelte` | Tabs: overview, eval runs, synthesis, Quick Compare, job queue |

## System Use Cases

- **SYS-1:** Bootstrap Superadmin Account
- **SYS-5:** Provision Organization (admin-initiated)
- **UC-0.1:** Provision a Customer Organization
- **UC-0.3:** Monitor Platform Health
- **UC-0.6:** Platform Ops (eval, synthesis, Quick Compare, job queue, registry refresh)
