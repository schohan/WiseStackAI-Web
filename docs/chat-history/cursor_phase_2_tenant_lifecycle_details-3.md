# Phase 2 tenant lifecycle details
_Exported on 2/22/2026 at 01:06:21 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (197-271) 

---

**Cursor**

I'll implement the Team module (Task 2.3). Let me start by reading the context files and exploring existing patterns.

Now let me explore the existing module implementations and middleware details for exact patterns to follow.

Let me read the actual source files to get the exact code patterns.

Let me check the audit schema for the available `AuditAction` types, and also look at the tier limits for teams.

I now have a thorough understanding of all patterns. Let me implement the Team module.

Now let me create all the files.

Now let me check for any linter errors and verify the implementation.

Let me also verify the RBAC schema has the permission keys we're using (`team.view`, `team.create`, `team.manage`, `team.delete`).

All permission keys are properly defined in the RBAC schema. Let me do a quick TypeScript check to make sure everything compiles.

All 7 errors are pre-existing in `src/test/modules/audit/audit.test.ts` — none are in the files I created. The Team module compiles cleanly.

Task 2.3 — Team Module is complete. Here's a summary of what was built:

---

### Files created

| File | Purpose |
|---|---|
| `src/lib/modules/teams/team.schema.ts` | `TeamDocument`, `CreateTeamInput`, `UpdateTeamInput` interfaces, `TEAMS_COLLECTION` constant, `TIER_TEAM_LIMITS` map, and 5 error classes |
| `src/lib/modules/teams/team.repository.ts` | `TeamRepository` scoped to `orgId` with `findAll`, `findById`, `findBySlug`, `create`, `update`, `delete`, `countByOrg` |
| `src/lib/modules/teams/team.service.ts` | `TeamService` with full business logic: `createTeam`, `updateTeam`, `deleteTeam`, `listTeams`, `getTeam` |
| `src/pages/api/orgs/[orgId]/teams/index.ts` | `GET` (list teams) and `POST` (create team) endpoints |
| `src/pages/api/orgs/[orgId]/teams/[teamId].ts` | `GET` (detail), `PUT` (update), `DELETE` (remove) endpoints |

### Key behaviors

- **Name uniqueness** — slug is derived from name; duplicates within the org return 409
- **Tier limits** — team count checked against `TIER_TEAM_LIMITS` (free: 1, team: 3, platform: 10, enterprise: unlimited) before creation
- **Auto-membership** — creator automatically gets `team_admin` membership via the roles collection
- **Delete guards** — the "General" default team cannot be deleted; teams with active projects cannot be deleted; team memberships are cleaned up on delete
- **Audit logging** — all mutations (create, update, delete) log to `auditLogs` via `AuditLogRepository` + `createAuditEntry`
- **Middleware chain** — every route follows `requireAuth → resolveTenantContext → requirePermission` using the existing permissions (`team.view`, `team.create`, `team.manage`, `team.delete`)

### Verification

- Zero linter errors in new files
- TypeScript compiles cleanly (only pre-existing errors in an unrelated test file)
- All permission keys verified against `rbac.schema.ts`

