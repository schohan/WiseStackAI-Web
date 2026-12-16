# Module: Membership

## Purpose

Who belongs to which organization and team, with which role. RBAC reads memberships on every permission check.

## What it does

- A membership links `userId`, `organizationId`, an optional `teamId` (null for org level) and a `roleId`. A user can belong to many orgs and hold different roles in different teams.
- Status is `active`, `deactivated` or `deleted` (`MEMBERSHIP_STATUS`). RBAC only counts `active` rows, or rows with no status (`lib/middleware/rbac.ts`). Nothing is hard-deleted.
- Org members join through invites (see [invite](./invite.md)); there is no direct "add org member" route. Existing org members are added to teams by `userId`.
- Change role checks the role's scope (org or team) and refuses to demote the last `org_admin`.
- Deactivate and reactivate: a reversible suspension of one membership (`member.deactivate`, `member.reactivate`).
- Remove (`DELETE /members/[memberId]`): `removeUserFromOrg` soft-deletes all of the user's memberships in the org, org and team (`member.remove_user`), then deletes all of the user's sessions. The last `org_admin` cannot be removed.
- Restore: brings back one soft-deleted membership (`member.restore`), after a seat check.
- Rejoin: accepting an invite calls `MembershipRepository.activate`, which upserts on the unique `(userId, organizationId, teamId)` key. A removed member invited again gets their old row back, active with the invited role.
- When a member has no active membership left, their projects are reassigned (`reassignProjectsOfDepartedMember`, `lib/modules/projects/project-owner.ts`).
- Set password: an org admin can set a member's password or email them a reset link (`mode: set | link`). It refuses OAuth-only members, the caller's own account (use `POST /api/user/password`) and, for non-superadmins, a superadmin's account.
- Seat limits: adding an org-level membership or restoring one checks `maxSeats` (`-1` is unlimited). Seat limits come from billing per plan; see `lib/features/billing/workflows/accounts/plan-config.ts`. Invite creation also counts pending invites as seats.
- UI: `/app/members` (`components/members/MemberManager.svelte`).

## Access

| Route | Permission |
| --- | --- |
| `GET /members` | `member.manage`, else `org.view` |
| `GET`, `PUT /members/[memberId]` | `member.manage` |
| `DELETE /members/[memberId]` | `member.remove` |
| `POST /members/[memberId]/deactivate`, `reactivate`, `restore`, `password` | `member.manage` |
| `GET /teams/[teamId]/members` | `team.view` or `team.manage` |
| `POST /teams/[teamId]/members` | Team creator or team admin (`userCanAddMembersToTeam`) |
| `PUT /teams/[teamId]/members/[memberId]` | `member.manage` |
| `DELETE /teams/[teamId]/members/[memberId]` | `member.remove` |

Role holders: see the [permission inventory](./rbac/permission-and-flag-inventory.md).

## Data

`memberships`: `userId`, `organizationId`, `teamId`, `roleId`, `status`, `deactivatedAt`, `deletedAt`, `createdAt`, `updatedAt`. Unique index on `(userId, organizationId, teamId)`.

## Routes

Folders: `pages/api/orgs/[orgId]/members/` and `pages/api/orgs/[orgId]/teams/[teamId]/members/`. See [team](./team.md) for team CRUD.

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/membership/membership.service.ts` | Add, change role, deactivate, reactivate, soft delete, restore, remove user, seat check |
| `lib/modules/membership/membership.repository.ts` | `memberships` access, admin and member counts |
| `lib/modules/membership/membership.schema.ts` | Document, statuses, role scopes, errors |
| `lib/modules/auth/password.service.ts` | Password set and reset used by the password route |

Runbook: [user offboarding](../runbooks/11-user-offboarding.md).

## Not built

- Pagination of team member lists (org lists use `limit`/`offset`).
