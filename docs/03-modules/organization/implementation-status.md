# Module: Organization -- Implementation Status

## Overview

Organization CRUD and self-service provisioning are implemented: create org (POST), get detail (GET), update (PUT). Provisioning creates org, billing account, default "General" team, owner membership or invite, and team_admin membership. List orgs (GET /api/orgs), deactivate (DELETE), and dedicated settings endpoints are not implemented.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Create organization (self-service)** — POST `/api/orgs` with name, industry, teamSize; auto-derives slug; creates org, billing account, default team, owner membership (or invite if owner email not found), team_admin membership; audit log; blocks if user already has any org membership
- **Get organization detail** — GET `/api/orgs/:orgId` returns org with memberCount and teamCount; requires membership or superadmin
- **Update organization** — PUT `/api/orgs/:orgId` updates name, settings, featureFlags; requires `org.manage` permission
- **Schema** — Organization document (name, slug, ownerId, plan, settings, featureFlags, status), CreateOrganizationInput, UpdateOrganizationInput, DEFAULT_FEATURE_FLAGS per plan, DEFAULT_BILLING_LIMITS, DEFAULT_SETTINGS
- **Repository** — findAll (paginated, optional status filter), findById, findBySlug, create, update, updateStatus
- **Service** — createOrganization (slug uniqueness, owner lookup, provisioning flow), updateOrganization, getOrganization (with stats), suspendOrganization (not exposed via API)
- **Provisioning flow** — Creates org → billing account → default "General" team → owner membership or invite → team_admin membership; audit logs org.create
- **Slug uniqueness** — Validated before create; SlugConflictError on conflict
- **Invite when owner is new user** — If ownerEmail not found in users, creates invite via InviteRepository with role org_admin
- **Audit** — Logs org.create, org.update, org.suspend

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| POST | `/api/orgs` | Yes | — (membership check: no org yet) | Create organization (self-service signup) |
| GET | `/api/orgs/:orgId` | Yes | Membership or superadmin | Get organization details with member/team counts |
| PUT | `/api/orgs/:orgId` | Yes | `org.manage` | Update organization (name, settings, featureFlags) |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/modules/organization/organization.schema.ts` | 155 | Interfaces: OrganizationDocument, CreateOrganizationInput, UpdateOrganizationInput; DEFAULT_FEATURE_FLAGS, DEFAULT_BILLING_LIMITS, DEFAULT_SETTINGS |
| `apps/control-plane/src/lib/modules/organization/organization.repository.ts` | 123 | findAll, findById, findBySlug, create, update, updateStatus |
| `apps/control-plane/src/lib/modules/organization/organization.service.ts` | 279 | createOrganization, updateOrganization, getOrganization, suspendOrganization; provisioning helpers; SlugConflictError, OrgNotFoundError |
| `apps/control-plane/src/pages/api/orgs/index.ts` | 95 | POST create org (self-service) |
| `apps/control-plane/src/pages/api/orgs/[orgId]/index.ts` | 104 | GET detail, PUT update |

## Supported Workflows

- **UC-1.1 / org onboarding** (`docs/00-product/user-stories-by-module.md` §3) — Partially supported. Org creation (profile: name, industry, size) works via POST `/api/orgs`. Default team "General" is created automatically. Invite users and assign roles are handled by the Invite and Membership modules, not the Organization module.
- **SYS-5: Provision Organization (Tenant)** (`docs/00-product/system-use-cases.md`) — Implemented. createOrganization performs: validate slug uniqueness; create organizations document; create billingAccounts document; create default "General" team; create memberships (org_admin + team_admin) or invite if owner email not found; log to auditLogs.
- **SYS-6: Create Team** — The default team is created during org provisioning. Additional team creation is handled by the Team module (POST `/api/orgs/:orgId/teams`), not the Organization module.

## Gaps: Design vs Implementation

From `docs/03-modules/organization/module-context.md`:

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| GET `/api/orgs` — List organizations the current user belongs to | — | Not implemented. No endpoint to list orgs for the current user. Admin/superadmin uses `/api/admin/organizations` and `/api/superadmin/organizations` instead. |
| DELETE `/api/orgs/:orgId` — Deactivate organization (soft delete) | — | Not implemented. OrganizationService has suspendOrganization but no deactivateOrganization; repository has updateStatus which could set "deactivated"; no API route. |
| GET `/api/orgs/:orgId/settings` — Get organization settings and feature flags | — | Not implemented. Settings are returned as part of GET `/api/orgs/:orgId` detail; no dedicated settings endpoint. |
| PUT `/api/orgs/:orgId/settings` — Update organization settings | — | Not implemented. PUT `/api/orgs/:orgId` accepts settings in the body; no dedicated settings route. |
| `apps/control-plane/src/pages/api/orgs/[orgId]/settings.ts` | — | File does not exist. |
| Permission `org.create` for create | Membership check: user must have no org membership | Different authorization model; POST blocks if user already belongs to any org. |
| Permission `org.view` for viewing | resolveTenantContext (membership or superadmin) | No explicit org.view permission check. |
| Permission `org.delete` for deactivate | — | Not applicable; DELETE not implemented. |
| Only active orgs can be accessed | — | resolveTenantContext does not filter by org.status; suspended/deactivated orgs may still be accessible to members. |
| Provisioning is transactional (atomic) | Sequential awaits | If a step fails mid-flow, prior steps (org, billing, team) remain; no MongoDB transaction. |
| A user can belong to multiple organizations | POST blocks if user has any membership | Self-service signup restricts to single org per user. Multi-org is supported for admin-provisioned orgs. |

## Integration Points

- **Auth** — Reads `users` collection to resolve owner by email; uses session for actorId.
- **Audit** — `AuditLogRepository`, `createAuditEntry`; logs org.create, org.update, org.suspend.
- **Invites** — `InviteRepository` for creating owner invite when owner email not found.
- **Billing** — Direct insert into `billingAccounts` with plan, limits, usage, trial dates.
- **Teams** — Direct insert into `teams` for default "General" team.
- **Memberships** — Direct insert into `memberships` for org_admin and team_admin; reads `roles` for org_admin and team_admin role IDs.
- **Middleware** — `requireAuth`, `requirePermission`, `resolveTenantContext` from `apps/control-plane/src/lib/middleware`.
- **Admin module** — POST `/api/admin/organizations` delegates to OrganizationService.createOrganization for superadmin provisioning.

## Enhancement Context

- **Single-org restriction** — Self-service POST blocks creation if user has any membership. To support multi-org self-service, remove or relax this check.
- **Transactional provisioning** — Consider wrapping createOrganization in `db.withTransaction()` for atomicity (requires replica set in production).
- **Status enforcement** — Add `org.status === "active"` check in resolveTenantContext or equivalent to block access to suspended/deactivated orgs.
- **RBAC seeds** — createOwnerMembership and createTeamAdminMembership require `org_admin` and `team_admin` roles; ensure RBAC seeds (SYS-3) have run.
- **Invite flow** — InviteRepository.create does not send email; invitation email sending is a separate concern.
- **Billing account shape** — Service writes a fixed structure to billingAccounts; ensure it matches Billing module expectations (limits, usage, stripeCustomerId, etc.).
