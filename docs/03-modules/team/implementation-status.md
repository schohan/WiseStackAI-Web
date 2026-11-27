# Module: Team — Implementation Status

## Overview

The Team module manages team CRUD within an organization, including name validation (slug-based uniqueness), tier-based team limits, creator auto-membership as `team_admin`, and lifecycle audit logging. Paths use `/api/orgs/[orgId]/teams` and `/api/orgs/[orgId]/teams/[teamId]` as specified in the design. Team members are listed via `/api/orgs/[orgId]/teams/[teamId]/members` (Membership module).

## Implementation Status: Implemented

## Implemented Capabilities

- **List teams**: GET returns all teams in the org with `memberCount` per team
- **Create team**: POST with `name` and optional `description`; validates uniqueness, tier limits, creates team_admin membership for creator, audits
- **Get team detail**: GET single team by ID with `memberCount`
- **Update team**: PUT name and/or description; validates uniqueness on name change; audits
- **Delete team**: DELETE if not default "General", not containing projects; cascades membership deletion; audits
- **Name uniqueness**: Slug derived from name; uniqueness enforced via `findBySlug` before create/update
- **Tier limits**: `TIER_TEAM_LIMITS` (free: 1, team: 3, platform: 10, enterprise: unlimited) enforced in `checkTeamLimit()`
- **Creator membership**: `createTeamAdminMembership()` inserts `team_admin` role membership on create
- **Default team protection**: `slug === "general"` blocks delete via `DefaultTeamDeleteError`
- **Project check on delete**: Blocks delete if team has projects (see Gaps for status filter)
- **Audit logging**: `team.create`, `team.update`, `team.delete` logged via `AuditLogRepository`
- **Error types**: `TeamNameConflictError`, `TeamNotFoundError`, `TeamLimitError`, `TeamHasActiveProjectsError`, `DefaultTeamDeleteError`

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/[orgId]/teams` | Yes | team.view | List teams with member counts |
| POST | `/api/orgs/[orgId]/teams` | Yes | team.create | Create team (name, description) |
| GET | `/api/orgs/[orgId]/teams/[teamId]` | Yes | team.view | Get team detail with member count |
| PUT | `/api/orgs/[orgId]/teams/[teamId]` | Yes | team.manage | Update team name/description |
| DELETE | `/api/orgs/[orgId]/teams/[teamId]` | Yes | team.delete | Delete team (if empty, not default) |
| GET | `/api/orgs/[orgId]/teams/[teamId]/members` | Yes | team.view | List team members (Membership module) |

*Note: POST to add members is at `/api/orgs/[orgId]/teams/[teamId]/members` (Membership module, `member.invite`).*

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/teams/team.schema.ts` | `TeamDocument`, `CreateTeamInput`, `UpdateTeamInput`, `TIER_TEAM_LIMITS`, error classes |
| `apps/control-plane/src/lib/modules/teams/team.repository.ts` | `TeamRepository`: findAll, findById, findBySlug, create, update, delete, countByOrg |
| `apps/control-plane/src/lib/modules/teams/team.service.ts` | `TeamService`: createTeam, updateTeam, deleteTeam, listTeams, getTeam; slug generation, tier check, audit |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/teams/[teamId].ts` | GET detail, PUT update, DELETE |

*Design spec references `apps/control-plane/src/lib/modules/team/` (singular); implementation uses `apps/control-plane/src/lib/modules/teams/` (plural).*

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|------|
| **Flow 3.1: Create a Team** | Supported | POST teams with name, description; creator becomes team_admin; tier limits enforced |
| **Flow 3.2: Invite User to Join a Team** | Supported | Via Membership module: POST `/teams/[teamId]/members` with userId, roleId |
| **Flow 3.3: Accept an Invitation to Join a Team** | Supported | Via Invite/Membership modules; not Team module |
| **Flow 3.4: Reject an Invitation to Join a Team** | Supported | Via Invite module |
| **Flow 3.5: Remove User from Team** | Supported | Via Membership module: DELETE `/teams/[teamId]/members/[memberId]` |
| **SYS-6: Create Team** | Supported | Full flow: validate name, check tier, create team, create team_admin membership, audit |
| **UC-1.1: Onboard Organization and Invite Team** | Partially supported | Team creation yes; invite flow in Membership/Invite modules |

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|-----------------|-----|
| Key files: `apps/control-plane/src/lib/modules/team/` | `apps/control-plane/src/lib/modules/teams/` | Path uses plural `teams` |
| "Teams cannot be deleted if they contain **active** projects. All projects must be archived first." | `countDocuments({ teamId, organizationId })` — no status filter | Implementation counts **all** projects; design implies only **active** projects block delete. Teams with only archived projects should be deletable per design. |
| `GET /api/orgs/:orgId/teams/:teamId/members` | Implemented at `/teams/[teamId]/members/index.ts` | Route exists; implemented in Membership module, not Team module (correct separation). |
| User flow 3.1: "Optionally set default preset or project" | Not implemented | Team document has no `defaultPresetId` or `defaultProjectId`; create/update do not accept these fields. |

Additional notes:

- **Organization validation**: Design says "Organization module validates orgId exists and is active." Implementation uses `resolveTenantContext` for org resolution; org existence is validated implicitly. No explicit check for org `status === "active"` before team operations.
- **Billing module**: Design lists Billing module as dependency for tier limits. Implementation reads `org.plan` from `organizations` collection directly; no BillingService call. Tier limits are defined in `team.schema.ts` and enforced in `TeamService.checkTeamLimit()`.

## Integration Points

| Module | Integration |
|--------|-------------|
| **Organization** | `resolveTenantContext` provides orgId; team operations scoped to org |
| **Membership** | `createTeamAdminMembership()` on create; `deleteMany` memberships on delete; `listTeamMembers` via MembershipService at members route |
| **Billing** | Tier limits read from `organizations.plan`; `TIER_TEAM_LIMITS` in team.schema |
| **Audit** | `AuditLogRepository.log()` for team.create, team.update, team.delete via `createAuditEntry()` |
| **Project** | Delete blocked if projects exist (count from `projects` collection); no ProjectService call |
| **RBAC** | `requirePermission` for team.view, team.create, team.manage, team.delete |

## Enhancement Context

- **Slug generation**: `generateSlug()` lowercases, trims, strips non-word chars, replaces spaces with hyphens. Collisions possible for names that map to same slug (e.g. "Team A" and "team a").
- **Default team**: Identified by `slug === "general"`. Created during org provisioning (SYS-5) by OrganizationService; Team module does not create it.
- **Membership cascade**: On delete, team memberships are deleted before the team document. Projects are not auto-archived; design requires manual archival before delete.
- **List response**: `listTeams()` and `getTeam()` return `TeamWithMemberCount` (team + memberCount). Member count is computed per team via `countDocuments` on memberships.
