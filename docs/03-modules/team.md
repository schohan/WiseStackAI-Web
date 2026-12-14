# Module: Team

## Purpose

Teams group members inside an organization. Team-scoped resources (projects with `teamId`, and the
work in them) belong to one team, and team roles (`team_admin`, `team_member`) apply to one team.

## What it does

- Create, list, read, rename and delete teams. Lists include a `memberCount` per team.
- Gives the creator a `team_admin` membership on the new team.
- Enforces the org's team limit (`maxTeams` from `effectiveLimitsForOrg` in
  `lib/features/billing/workflows/accounts/effective-limits.ts`: plan default plus any per-org
  override; `-1` is unlimited).
- Protects the default "General" team (slug `general`), created when the org is provisioned, from
  deletion.
- Refuses to delete a team that still has any project, archived or not. Deleting a team also deletes
  its memberships.
- Audits `team.create`, `team.update`, `team.delete`.

### Active team

The app works in one active team at a time, chosen in the team switcher and resolved per request by
`resolveTeamContext` (`lib/team-context.ts`). Routes that create team-scoped work call
`requireActiveTeamId` or `resolveTeamIdForRequest` (`lib/middleware/active-team.ts`); a `teamId` sent
by the client must match the active team.

## Access

| Action | Permission |
| --- | --- |
| List, read | `team.view` or `team.manage` |
| Create | `team.create` |
| Rename, edit description | `team.manage` |
| Delete | `team.delete` |
| Add an existing org member to a team | Superadmin, an org role with `member.invite`, the team's admin, or the team's creator (`lib/modules/teams/team-member-access.ts`) |
| Change a team member's role, remove them | `member.manage`, `member.remove` |

Suspended orgs are refused in middleware before any team route runs (see [organization](organization.md)).

## Data

`teams` (`lib/modules/teams/team.schema.ts`):

```
{ _id, organizationId, name, slug, description?, createdBy, createdAt, updatedAt }
```

Names are unique per org by slug (checked in code). Team memberships live in `memberships` with
`teamId` set (see [membership](membership.md)).

## Routes

Folder: `pages/api/orgs/[orgId]/teams/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET, POST | `/teams` | `team.view`/`team.manage`, `team.create` |
| GET, PUT, DELETE | `/teams/[teamId]` | `team.view`/`team.manage`, `team.manage`, `team.delete` |
| GET, POST | `/teams/[teamId]/members` | `team.view`/`team.manage`; POST as above |
| PUT, DELETE | `/teams/[teamId]/members/[memberId]` | `member.manage`, `member.remove` |

UI: `pages/app/teams.astro`.

## Code map

| File | Role |
| --- | --- |
| `lib/modules/teams/team.schema.ts` | Document, inputs, errors |
| `lib/modules/teams/team.repository.ts` | Org-scoped data access |
| `lib/modules/teams/team.service.ts` | Create/update/delete, limit check, creator membership, audit |
| `lib/modules/teams/team-member-access.ts` | Who may add members to a team |
| `pages/api/orgs/[orgId]/teams/[teamId].ts` | Detail, update, delete |

## Not built

- Moving a team's projects to another team before deleting it.
