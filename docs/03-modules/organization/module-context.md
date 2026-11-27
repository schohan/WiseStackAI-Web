# Module: Organization

## Responsibility

Manages tenant (organization) CRUD, including provisioning with default settings, billing account, and default team.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs` | List organizations the current user belongs to |
| POST | `/api/orgs` | Create a new organization (self-service signup) |
| GET | `/api/orgs/:orgId` | Get organization details |
| PUT | `/api/orgs/:orgId` | Update organization settings |
| DELETE | `/api/orgs/:orgId` | Deactivate an organization (soft delete) |
| GET | `/api/orgs/:orgId/settings` | Get organization settings and feature flags |
| PUT | `/api/orgs/:orgId/settings` | Update organization settings |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `organizations` | Read/Write | Organization records |
| `billingAccounts` | Write (on provision) | Billing account created during org provisioning |
| `teams` | Write (on provision) | Default "General" team created during provisioning |
| `memberships` | Write (on provision) | Org admin membership created during provisioning |
| `invites` | Write (on provision) | Invite created if admin email is a new user |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Team module | Creates default "General" team on org provisioning |
| Membership module | Creates org_admin membership for the org owner |
| Invite module | Creates invite if the designated admin is not an existing user |
| Billing module | Creates billing account on org provisioning |
| Audit module | Logs provisioning and all mutations |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `org.create` | Create a new organization |
| `org.manage` | Update organization settings |
| `org.delete` | Deactivate an organization |
| `org.view` | View organization details |

## Invariants

- Organization `slug` must be globally unique (URL-safe identifier).
- Provisioning is transactional: creates org + billing account + default team + admin membership/invite atomically.
- If the admin email matches an existing user, a membership is created directly. If not, an invite is created.
- Organizations support `status`: `active`, `suspended`, `deactivated`. Only active orgs can be accessed.
- A user can belong to multiple organizations (multi-org support).
- Every query on org-scoped data downstream must include `organizationId`.

## Document Structure

```
{
  _id, name, slug, ownerId,
  plan: "free" | "team" | "platform" | "enterprise",
  settings: {
    industry, size, region, timezone,
    defaultPresetConfig: {},
    complianceRequirements: [],
    budgetThresholds: {}
  },
  featureFlags: {},
  status: "active" | "suspended" | "deactivated",
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/organization/organization.schema.ts` | Interfaces for Organization document and input types |
| `apps/control-plane/src/lib/modules/organization/organization.repository.ts` | Data access for organizations collection |
| `apps/control-plane/src/lib/modules/organization/organization.service.ts` | Provisioning flow, validation, slug uniqueness |
| `apps/control-plane/src/pages/api/orgs/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/index.ts` | GET detail, PUT update, DELETE deactivate |
| `apps/control-plane/src/pages/api/orgs/[orgId]/settings.ts` | GET/PUT org settings |

## System Use Cases

- **SYS-5:** Provision Organization (Tenant)
- **UC-0.1:** Provision a Customer Organization
- **UC-1.1:** Onboard Organization and Invite Team
