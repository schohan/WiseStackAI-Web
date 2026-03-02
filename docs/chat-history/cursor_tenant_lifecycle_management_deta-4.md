# Tenant lifecycle management details
_Exported on 2/22/2026 at 01:12:36 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (272-353) 

---

**Cursor**

I'll implement the Membership module (Task 2.4). Let me start by reading all the context files to understand the patterns and architecture.

Let me look at the existing modules and middleware for reference patterns.

Let me also check the audit and RBAC modules for the patterns they use.

Now let me read the existing invite and team services to see how they currently handle memberships directly.

I now have a thorough understanding of all the patterns. Let me implement the Membership module.

Now let me create the API routes. I'll create both org-level and team-level routes in parallel.

Now let me verify the imports resolve correctly and check for linter errors.

Let me verify the import paths for the deeply nested team member routes are correct by checking the directory structure.

Let me also do a quick TypeScript check on the new files.

All 7 TypeScript errors are pre-existing in `src/test/modules/audit/audit.test.ts` — none in the membership module files. The new code compiles cleanly.

All done. Here's a summary of what was built:

---

## Membership Module — Implementation Summary

### Module layer (`src/lib/modules/membership/`)

**`membership.schema.ts`** — Types, constants, error classes
- `MembershipDocument` interface with `_id, userId, organizationId, teamId, roleId, createdAt, updatedAt`
- `CreateMembershipInput`, `MembershipQueryOptions`, `MembershipWithDetails` (enriched with user + role info)
- Role scope constants: `ORG_LEVEL_ROLES` (org_admin, org_member, viewer), `TEAM_LEVEL_ROLES` (team_admin, team_member)
- 7 error classes: `MembershipNotFoundError`, `LastOrgAdminError`, `DuplicateMembershipError`, `InvalidRoleScopeError`, `SeatLimitError`, `UserNotFoundError`, `RoleNotFoundError`

**`membership.repository.ts`** — Data access, org-scoped via constructor
- `findByUser(userId)` — all memberships for a user in this org
- `findByOrg(options)` — paginated org-level members with user/role details via `$lookup` aggregation
- `findByTeam(teamId)` — team members with user/role details
- `findOne(userId, teamId?)` — specific membership check
- `findById / findByIdWithDetails` — single membership lookups
- `create / updateRole / delete / deleteAllForUser` — mutations
- `countOrgAdmins / countOrgMembers` — for invariant checks

**`membership.service.ts`** — Business logic with audit logging
- `addMember` — validates user exists, validates role scope, checks duplicates, checks seat limit, creates membership, audits
- `removeMember` — prevents removing last org_admin, cascades (removing org-level membership removes all team memberships), audits
- `changeRole` — validates new role scope, prevents downgrading last org_admin, audits with before/after state
- `listOrgMembers / listTeamMembers / getMember` — read operations with enriched details
- `getUserPermissions` — resolves all permissions for a user from their memberships

### API routes

| Method | Route | Permission |
|--------|-------|------------|
| GET | `/api/orgs/[orgId]/members` | `member.manage` or `org.view` |
| GET | `/api/orgs/[orgId]/members/[memberId]` | `member.manage` |
| PUT | `/api/orgs/[orgId]/members/[memberId]` | `member.manage` |
| DELETE | `/api/orgs/[orgId]/members/[memberId]` | `member.remove` |
| GET | `/api/orgs/[orgId]/teams/[teamId]/members` | `team.view` |
| POST | `/api/orgs/[orgId]/teams/[teamId]/members` | `member.invite` |
| PUT | `/api/orgs/[orgId]/teams/[teamId]/members/[memberId]` | `member.manage` |
| DELETE | `/api/orgs/[orgId]/teams/[teamId]/members/[memberId]` | `member.remove` |

### Key invariants enforced
- Cannot remove the last `org_admin` from an org
- Removing an org-level membership cascades to remove all team memberships
- Org-scoped roles cannot be assigned with a `teamId`, team-scoped roles require one
- Seat limits checked from `billingAccounts` before adding org-level members
- Compound duplicate check on `(userId, organizationId, teamId)`

