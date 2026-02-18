# Module: Admin

## Responsibility

Provides superadmin operations for tenant management, platform health monitoring, support tools, and global registry management.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/orgs` | List all organizations with status, plan, and usage summary |
| GET | `/api/admin/orgs/:orgId` | Get detailed organization info (billing, usage, members) |
| POST | `/api/admin/orgs` | Provision a new organization (triggers SYS-5 flow) |
| PUT | `/api/admin/orgs/:orgId` | Update organization settings, plan, or status |
| PUT | `/api/admin/orgs/:orgId/suspend` | Suspend an organization |
| PUT | `/api/admin/orgs/:orgId/activate` | Reactivate a suspended organization |
| GET | `/api/admin/health` | Platform health dashboard data (uptime, error rates, active tenants) |
| GET | `/api/admin/users` | List all users across the platform |
| POST | `/api/admin/impersonate/:userId` | Impersonate a user for support purposes |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `organizations` | Read/Write | Tenant listing and management |
| `users` | Read | User listing and support lookup |
| `billingAccounts` | Read | Usage and billing status per org |
| `auditLogs` | Read | Platform-wide audit trail |
| `systemConfig` | Read | Feature flags and settings |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Organization module | Delegates tenant provisioning logic |
| Billing module | Reads billing/usage data |
| Audit module | Writes admin action audit entries |
| Auth module | Impersonation session management |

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
| `src/lib/modules/admin/admin.service.ts` | Platform admin business logic |
| `src/pages/api/admin/orgs/index.ts` | GET list, POST create |
| `src/pages/api/admin/orgs/[orgId].ts` | GET detail, PUT update |
| `src/pages/api/admin/health.ts` | Platform health endpoint |

## System Use Cases

- **SYS-1:** Bootstrap Superadmin Account
- **SYS-5:** Provision Organization (admin-initiated)
- **UC-0.1:** Provision a Customer Organization
- **UC-0.3:** Monitor Platform Health
