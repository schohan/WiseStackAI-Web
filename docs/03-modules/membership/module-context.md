# Module: Membership

## Responsibility

Manages user-to-organization and user-to-team role assignments, enabling multi-org and multi-team access control.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/members` | List all members of an organization |
| GET | `/api/orgs/:orgId/members/:memberId` | Get a specific membership record |
| PUT | `/api/orgs/:orgId/members/:memberId` | Update a member's role |
| DELETE | `/api/orgs/:orgId/members/:memberId` | Remove a member from the organization |
| POST | `/api/orgs/:orgId/teams/:teamId/members` | Add a user to a team (with team role) |
| PUT | `/api/orgs/:orgId/teams/:teamId/members/:memberId` | Update a team member's role |
| DELETE | `/api/orgs/:orgId/teams/:teamId/members/:memberId` | Remove a user from a team |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `memberships` | Read/Write | User-org and user-team role assignments |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| RBAC module | Validates that the assigned role exists and the actor has permission |
| Organization module | Validates orgId exists |
| Team module | Validates teamId exists (for team-scoped memberships) |
| Billing module | Checks seat limits before adding members |
| Audit module | Logs membership changes |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `member.invite` | Add a member to an org or team |
| `member.manage` | Update a member's role |
| `member.remove` | Remove a member from an org or team |

## Invariants

- Compound unique index on `(userId, organizationId, teamId)`. A user can have exactly one role per org-team combination.
- `teamId: null` represents an org-level membership.
- A user can belong to multiple organizations (multi-org support).
- A user can have different roles in different teams within the same org.
- The last `org_admin` of an organization cannot be removed (prevents orphaned orgs).
- Org seat count is enforced by tier limits (Free: 2, Team: 10, Platform: 50, Enterprise: unlimited).
- Removing an org-level membership also removes all team-level memberships for that user in the org.

## Document Structure

```
{
  _id, userId, organizationId, teamId,
  roleId,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/membership/membership.schema.ts` | Interfaces for Membership document and input types |
| `apps/control-plane/src/lib/modules/membership/membership.repository.ts` | Data access for memberships collection |
| `apps/control-plane/src/lib/modules/membership/membership.service.ts` | Role validation, seat limit enforcement, cascade removal |
| `apps/control-plane/src/pages/api/orgs/[orgId]/members/index.ts` | GET list org members |
| `apps/control-plane/src/pages/api/orgs/[orgId]/members/[memberId].ts` | GET/PUT/DELETE org membership |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/members/index.ts` | POST add team member |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/members/[memberId].ts` | PUT/DELETE team membership |

## System Use Cases

- **SYS-3:** Seed RBAC Roles & Permissions (memberships reference roles)
- **SYS-7:** Invite & Onboard User (invite acceptance creates membership)
- **UC-1.10:** Manage Organization Users and Roles
