# Module: Membership -- Implementation Status

## Overview

The Membership module manages user-to-organization and user-to-team role assignments, enabling multi-org and multi-team access control. It provides CRUD operations for org-level and team-level memberships, with role validation, seat limit enforcement, last-org-admin protection, and cascade removal when org membership is deleted.

## Implementation Status: Implemented

## Implemented Capabilities

- **Schema**: Full `MembershipDocument`, `CreateMembershipInput`, `MembershipWithDetails` (enriched with user + role), `MembershipQueryOptions`; error classes (`MembershipNotFoundError`, `LastOrgAdminError`, `DuplicateMembershipError`, `InvalidRoleScopeError`, `SeatLimitError`, `UserNotFoundError`, `RoleNotFoundError`); role scope constants (`ORG_LEVEL_ROLES`, `TEAM_LEVEL_ROLES`)
- **Repository**: `findByUser`, `findByOrg` (paginated with user/role lookup), `findByTeam`, `findOne`, `findById`, `findByIdWithDetails`, `create`, `updateRole`, `delete`, `deleteAllForUser`, `countOrgAdmins`, `countOrgMembers`
- **Service**: `addMember` (validates user exists, role scope, duplicates, seat limit; creates membership; audits `member.invite`), `removeMember` (last-org-admin check, cascade removal for org-level; audits `member.remove`), `changeRole` (validates role scope, last-org-admin on demotion; audits `member.role_change`), `listOrgMembers`, `listTeamMembers`, `getMember`, `getUserPermissions`
- **Invariants**: Compound unique index `(userId, organizationId, teamId)` in migration; `teamId: null` for org-level; last org_admin cannot be removed; org seat limit enforced via `billingAccounts.limits.maxSeats`; removing org-level membership cascades to all team memberships via `deleteAllForUser`
- **Audit**: `member.invite`, `member.role_change`, `member.remove` logged via `createAuditEntry` + `AuditLogRepository.log`
- **Org members API**: GET list (paginated, `member.manage` or `org.view`), GET single, PUT update role, DELETE remove
- **Team members API**: GET list (`team.view`), POST add (`member.invite`), PUT update role, DELETE remove

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/[orgId]/members` | Yes | member.manage or org.view | List org members (paginated, limit/offset) |
| GET | `/api/orgs/[orgId]/members/[memberId]` | Yes | member.manage | Get single org membership with user + role details |
| PUT | `/api/orgs/[orgId]/members/[memberId]` | Yes | member.manage | Update org member role |
| DELETE | `/api/orgs/[orgId]/members/[memberId]` | Yes | member.remove | Remove member from org (cascades to team memberships) |
| GET | `/api/orgs/[orgId]/teams/[teamId]/members` | Yes | team.view | List team members |
| POST | `/api/orgs/[orgId]/teams/[teamId]/members` | Yes | member.invite | Add user to team (userId, roleId in body) |
| PUT | `/api/orgs/[orgId]/teams/[teamId]/members/[memberId]` | Yes | member.manage | Update team member role |
| DELETE | `/api/orgs/[orgId]/teams/[teamId]/members/[memberId]` | Yes | member.remove | Remove user from team |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/modules/membership/membership.schema.ts` | 117 | Interfaces, `MEMBERSHIPS_COLLECTION`, role constants, error classes |
| `apps/control-plane/src/lib/modules/membership/membership.repository.ts` | 264 | Data access: findByUser, findByOrg, findByTeam, findOne, findById, findByIdWithDetails, create, updateRole, delete, deleteAllForUser, countOrgAdmins, countOrgMembers |
| `apps/control-plane/src/lib/modules/membership/membership.service.ts` | 295 | addMember, removeMember, changeRole, listOrgMembers, listTeamMembers, getMember, getUserPermissions; role validation, seat limit, last-org-admin |
| `apps/control-plane/src/pages/api/orgs/[orgId]/members/index.ts` | 65 | GET list org members |
| `apps/control-plane/src/pages/api/orgs/[orgId]/members/[memberId].ts` | 211 | GET, PUT, DELETE org membership |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/members/index.ts` | 164 | GET list team members, POST add team member |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId]/members/[memberId].ts` | 185 | PUT, DELETE team membership |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **2.1 Invite User and Assign Role** | Supported | Invite created via Invite module; acceptance creates membership (invite.service inserts directly). Role assignment at invite time. |
| **2.2 Change User Role or Reassign Teams** | Supported | PUT org/team member updates role; team reassignment via POST add to team, DELETE remove from team |
| **3.2 Invite User to Join a Team** | Supported | POST `/api/orgs/[orgId]/teams/[teamId]/members` adds existing org user to team with role |
| **3.5 Remove User from Team** | Supported | DELETE team member; audit logged |
| **UC-1.10 Manage Organization Users and Roles** | Supported | List, update role, remove via membership APIs; invite flow via Invite module |
| **SYS-7 Invite & Onboard User** | Partially supported | Invite acceptance creates membership via invite.service direct insert (bypasses MembershipService); seat limit checked at invite creation |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|------|
| POST add org member | Not in design | Design specifies org members via invite acceptance only; no `POST /api/orgs/:orgId/members`. Implementation matches — org members added via Invite module acceptance. |
| GET team members | Not explicitly in design Public API table | Implemented as `GET /api/orgs/:orgId/teams/:teamId/members` — useful for listing before add; design implies it. |
| Seat limits: Free 2, Team 10, Platform 50, Enterprise unlimited | Reads `billingAccounts.limits.maxSeats` | Implementation delegates to billing; tier limits must be set correctly in billing setup. `-1` = unlimited. |
| Invite acceptance creates membership | Invite service calls `MembershipRepository.create()` | **Resolved.** Invite flow uses membership repo for consistent document shape and timestamps (`createdAt`, `updatedAt`). Invite module still owns flow and audits `member.accept`. |
| `member.accept` audit | Invite service logs `member.accept` | Membership module does not log it; invite module owns acceptance flow. Correct separation. |
| Document structure `{ _id, userId, organizationId, teamId, roleId, createdAt, updatedAt }` | Matches | **Resolved.** All membership documents created via `MembershipRepository.create()` (including invite acceptance); both timestamps set. |

## Integration Points

| Module | Integration |
|--------|-------------|
| **RBAC** | Validates role exists and scope (org vs team) via `roles` collection; `getUserPermissions` reads `rolePermissions` and `permissions` |
| **Organization** | `resolveTenantContext` validates orgId; org existence implied by route resolution |
| **Team** | Team members routes validate teamId; team existence implied by route resolution |
| **Billing** | `checkSeatLimit` reads `billingAccounts.limits.maxSeats` before adding org-level member |
| **Audit** | `createAuditEntry` + `AuditLogRepository.log` for `member.invite`, `member.role_change`, `member.remove` |
| **Auth** | `requireAuth` on all routes; `AUTH_COLLECTIONS.users` for `validateUserExists` |
| **Invite** | Invite acceptance creates membership via `MembershipRepository.create()` (consistent timestamps and document shape). Invite creation checks seat limit. |

## Enhancement Context

- **Org member add without invite**: Design does not support direct POST for org members; all org memberships come from invite acceptance. Adding existing users to org without invite would require a new endpoint.
- **Team member add**: Requires user to already be an org member. Design: "Add a user to a team" — implementation adds by `userId`; user must have org-level membership first (or be added via invite with team).
- **Pagination**: Org members support `limit`/`offset`; team members return all (no pagination). Team member count is typically small.
- **Permission fallback**: GET org members allows `org.view` if `member.manage` fails — enables viewers to list members.
- **Error codes**: API returns structured codes (`MEMBERSHIP_NOT_FOUND`, `LAST_ORG_ADMIN`, `INVALID_ROLE_SCOPE`, `ROLE_NOT_FOUND`, `DUPLICATE_MEMBERSHIP`, `SEAT_LIMIT`, `USER_NOT_FOUND`) for client handling.
