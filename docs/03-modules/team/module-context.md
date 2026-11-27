# Module: Team

## Responsibility

Manages team CRUD within an organization, including name validation and tier-based team limits.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/teams` | List teams in an organization |
| POST | `/api/orgs/:orgId/teams` | Create a new team |
| GET | `/api/orgs/:orgId/teams/:teamId` | Get team details |
| PUT | `/api/orgs/:orgId/teams/:teamId` | Update team name/description |
| DELETE | `/api/orgs/:orgId/teams/:teamId` | Delete a team (if empty) |
| GET | `/api/orgs/:orgId/teams/:teamId/members` | List team members |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `teams` | Read/Write | Team records within organizations |
| `memberships` | Write (on create) | Auto-creates team_admin membership for creator |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Organization module | Validates orgId exists and is active |
| Membership module | Creates team_admin membership for the team creator |
| Billing module | Checks tier limits on team count |
| Audit module | Logs team lifecycle events |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `team.create` | Create a new team |
| `team.manage` | Update team settings |
| `team.delete` | Delete a team |
| `team.view` | View team details and members |

## Invariants

- Team name must be unique within an organization.
- The team creator automatically receives a `team_admin` membership.
- Team count is enforced by tier limits (Free: 1, Team: 3, Platform: 10, Enterprise: unlimited).
- Teams cannot be deleted if they contain active projects. All projects must be archived first.
- The default "General" team (created during org provisioning) cannot be deleted.

## Document Structure

```
{
  _id, organizationId,
  name, slug, description,
  createdBy,
  createdAt, updatedAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/team/team.schema.ts` | Interfaces for Team document and input types |
| `apps/control-plane/src/lib/modules/team/team.repository.ts` | Data access for teams collection (always scoped to orgId) |
| `apps/control-plane/src/lib/modules/team/team.service.ts` | Name uniqueness validation, tier limit enforcement |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/index.ts` | GET detail, PUT update, DELETE |

## System Use Cases

- **SYS-6:** Create Team
- **UC-1.1:** Onboard Organization and Invite Team
