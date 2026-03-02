
# Phase 2 — Tenant Lifecycle

Build the multi-tenant infrastructure: organizations, invites, teams, memberships, projects, system config, billing tier definitions, and API keys. After this phase, superadmin can provision organizations, org admins can invite users and create teams, and users can create projects.

**Prerequisite:** Phase 1 is complete (schema, RBAC, superadmin, auth, middleware).

---

## Task Dependency Graph

```
2.1 Organization Module
 ├─► 2.2 Invite Module
 ├─► 2.3 Team Module
 └─► 2.4 Membership Module
       └─► 2.5 Project Module

2.6 System Config Module  (parallel with 2.1–2.5)
2.7 Billing Module        (after 2.1)
2.8 API Key Module        (after 2.1)
```

---

## Task 2.1 — Organization Module

**Implements:** SYS-5 (Provision Organization / Tenant)

**What gets built:**
- Schema at `src/lib/modules/organizations/organization.schema.ts`
- Repository at `src/lib/modules/organizations/organization.repository.ts`
- Service at `src/lib/modules/organizations/organization.service.ts`
- API routes at `src/pages/api/admin/organizations/` (superadmin creates orgs)
- API routes at `src/pages/api/orgs/[orgId]/index.ts` (org members read/update their org)

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-5 section — includes document structures)
- `docs/03-modules/organization/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-5: Provision Organization)
- docs/03-modules/organization/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the Organization module for WiseStackAI, covering SYS-5 (Provision Organization).

### What to generate

1. **Schema** at `src/lib/modules/organizations/organization.schema.ts`
   - Interface OrganizationDocument:
     { _id, name, slug, ownerId, plan: "free"|"team"|"platform"|"enterprise",
       settings: { industry?, size?, region?, timezone?, defaultPresetConfig, complianceRequirements, budgetThresholds },
       featureFlags: Record<string, boolean>,
       status: "active"|"suspended"|"deactivated", createdAt, updatedAt }
   - Interface CreateOrganizationInput: { name, slug, plan, ownerEmail, settings? }
   - Interface UpdateOrganizationInput: Partial of editable fields
   - Collection name constant: "organizations"

2. **Repository** at `src/lib/modules/organizations/organization.repository.ts`
   - Not tenant-scoped (orgs are global), but constructor takes Db
   - findAll(options: { limit, offset, status? }): paginated list
   - findById(id): single org
   - findBySlug(slug): single org
   - create(input): insert with createdAt/updatedAt
   - update(id, input): partial update with updatedAt
   - updateStatus(id, status): change org status

3. **Service** at `src/lib/modules/organizations/organization.service.ts`
   - createOrganization(input): validates slug uniqueness, creates org, creates billing account with tier defaults, creates default "General" team, creates org_admin membership if owner exists or creates invite if new user. Logs to audit.
   - updateOrganization(orgId, input): validates, updates, audit log.
   - getOrganization(orgId): returns org with computed stats (member count, team count).
   - suspendOrganization(orgId): sets status to suspended, audit log.

4. **API routes**
   - `src/pages/api/admin/organizations/index.ts`
     POST — superadmin creates an organization (calls service.createOrganization)
     GET — superadmin lists all organizations (already built in Phase 1, extend if needed)
   - `src/pages/api/orgs/[orgId]/index.ts`
     GET — org member reads their organization details (requires org.view or any org membership)
     PUT — org admin updates organization settings (requires org.manage)

### Flow (from SYS-5)
1. Superadmin POSTs to /api/admin/organizations with { name, slug, plan, ownerEmail, settings }
2. Service validates slug uniqueness
3. Creates organization document with default feature flags for the plan tier
4. Creates billingAccounts document linked to org
5. Creates default "General" team
6. If ownerEmail matches existing user → create membership (org_admin)
7. If ownerEmail is new → create invite (org_admin role)
8. Audit log entry

### Constraints
- Slug must be unique (return 409 if taken)
- Default feature flags come from SYS-9 tier table in use-cases-system.md
- Follow coding-standards.md API route template (auth check, RBAC, JSON responses)
- All mutations logged to audit
```

**Verification:**
- POST to create org — org, billing account, default team, and membership/invite all created
- POST with duplicate slug — returns 409
- GET as org member — returns org detail
- GET as non-member — returns 403

---

## Task 2.2 — Invite Module

**Implements:** SYS-7 (Invite & Onboard User)

**What gets built:**
- Schema at `src/lib/modules/invites/invite.schema.ts`
- Repository at `src/lib/modules/invites/invite.repository.ts`
- Service at `src/lib/modules/invites/invite.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/invites/` and `src/pages/api/invites/[token].ts`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-7 section — includes invite document structure)
- `docs/03-modules/invite/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-7: Invite & Onboard User)
- docs/03-modules/invite/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the Invite module for WiseStackAI, covering SYS-7 (Invite & Onboard User).

### What to generate

1. **Schema** at `src/lib/modules/invites/invite.schema.ts`
   - Interface InviteDocument:
     { _id, organizationId, teamId?, email, role, token, invitedBy, expiresAt, acceptedAt?, acceptedBy?, createdAt }
   - Interface CreateInviteInput: { email, role, teamId?, invitedBy }
   - Collection name constant: "invites"

2. **Repository** at `src/lib/modules/invites/invite.repository.ts`
   - Constructor takes Db and orgId
   - findByToken(token): finds invite by token (global query, not org-scoped — tokens are unique)
   - findByOrg(options): paginated list of invites for the org
   - findPendingByEmail(email): finds pending invites for this email in this org
   - create(input): generates secure random token, sets expiry (7 days), inserts
   - accept(token, acceptedBy): validates token exists, not expired, not already accepted. Sets acceptedAt and acceptedBy.
   - delete(id): removes an invite

3. **Service** at `src/lib/modules/invites/invite.service.ts`
   - createInvite(input): validates that invitee isn't already a member with same role, validates role is valid for scope, checks seat limit. Creates invite. Audit log.
   - acceptInvite(token, userId): validates token, creates membership, marks invite accepted. Audit log.
   - listInvites(orgId, options): returns pending invites
   - revokeInvite(orgId, inviteId): deletes the invite. Audit log.

4. **API routes**
   - `src/pages/api/orgs/[orgId]/invites/index.ts`
     GET — list invites for org (requires member.invite or org.manage)
     POST — create invite (requires member.invite)
   - `src/pages/api/orgs/[orgId]/invites/[inviteId].ts`
     DELETE — revoke invite (requires member.invite)
   - `src/pages/api/invites/[token].ts`
     GET — get invite details by token (public — for the invite acceptance page)
     POST — accept invite (requires authenticated user)

### Constraints
- Token is cryptographically random (use crypto.randomBytes or crypto.randomUUID)
- Invite expires after 7 days (TTL index handles cleanup)
- Accepting an invite creates a membership document
- Seat limit check: count existing members vs. billing tier limit
- Follow coding-standards.md patterns
```

**Verification:**
- Create invite — invite with token exists, expiry is 7 days out
- Accept invite — membership created, invite marked accepted
- Accept expired invite — returns error
- Accept already-accepted invite — returns error
- Create invite for existing member — returns error

---

## Task 2.3 — Team Module

**Implements:** SYS-6 (Create Team)

**What gets built:**
- Schema at `src/lib/modules/teams/team.schema.ts`
- Repository at `src/lib/modules/teams/team.repository.ts`
- Service at `src/lib/modules/teams/team.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/teams/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-6 section)
- `docs/03-modules/team/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-6: Create Team)
- docs/03-modules/team/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the Team module for WiseStackAI, covering SYS-6 (Create Team).

### What to generate

1. **Schema** at `src/lib/modules/teams/team.schema.ts`
   - Interface TeamDocument: { _id, organizationId, name, slug, description?, createdBy, createdAt, updatedAt }
   - Interface CreateTeamInput: { name, description? }
   - Collection name constant: "teams"

2. **Repository** at `src/lib/modules/teams/team.repository.ts`
   - Constructor takes Db and orgId
   - findAll(): list teams in this org
   - findById(id): single team
   - findBySlug(slug): single team in this org
   - create(input): insert with orgId, createdAt/updatedAt
   - update(id, input): partial update
   - delete(id): remove team

3. **Service** at `src/lib/modules/teams/team.service.ts`
   - createTeam(input, createdBy): validates name uniqueness within org, generates slug, checks tier team limit, creates team, creates team_admin membership for creator. Audit log.
   - updateTeam(teamId, input): validates, updates. Audit log.
   - deleteTeam(teamId): validates no active projects, removes team. Audit log.
   - listTeams(): returns all teams for the org with member counts.

4. **API routes** at `src/pages/api/orgs/[orgId]/teams/`
   - `index.ts`
     GET — list teams (requires team.view or any org membership)
     POST — create team (requires team.create)
   - `[teamId].ts`
     GET — get team detail (requires team.view)
     PUT — update team (requires team.manage)
     DELETE — delete team (requires team.delete)

### Constraints
- Team name must be unique within the org (slug is derived from name)
- Check tier limit on team count before creating
- Creator automatically becomes team_admin via membership
- Follow coding-standards.md patterns
```

**Verification:**
- Create team — team exists, creator has team_admin membership
- Create team with duplicate name — returns 409
- List teams — returns teams with member counts

---

## Task 2.4 — Membership Module

**Implements:** SYS-3 + SYS-7 (role assignments, membership management)

**What gets built:**
- Schema at `src/lib/modules/memberships/membership.schema.ts`
- Repository at `src/lib/modules/memberships/membership.repository.ts`
- Service at `src/lib/modules/memberships/membership.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/members/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/02-architecture/system-context.md` (Section 7: RBAC Model)
- `docs/03-modules/membership/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/02-architecture/system-context.md (Section 7: RBAC Model)
- docs/03-modules/membership/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the Membership module for WiseStackAI.

### What to generate

1. **Schema** at `src/lib/modules/memberships/membership.schema.ts`
   - Interface MembershipDocument:
     { _id, userId, organizationId, teamId?, roleId, createdAt, updatedAt }
   - Interface CreateMembershipInput: { userId, roleId, teamId? }
   - Collection name constant: "memberships"

2. **Repository** at `src/lib/modules/memberships/membership.repository.ts`
   - Constructor takes Db and orgId
   - findByUser(userId): all memberships for this user in this org (org-level + team-level)
   - findByOrg(options): paginated list of all memberships in this org, joined with user info
   - findByTeam(teamId): all memberships for a specific team
   - findOne(userId, teamId?): specific membership
   - create(input): insert membership
   - updateRole(membershipId, newRoleId): change role. Audit log.
   - delete(membershipId): remove membership

3. **Service** at `src/lib/modules/memberships/membership.service.ts`
   - addMember(input): validates user exists, validates role is valid for scope, checks seat limit, creates membership. Audit log.
   - removeMember(membershipId): validates not removing last org_admin, removes. Audit log.
   - changeRole(membershipId, newRoleId): validates role is valid for the membership scope. Audit log.
   - listOrgMembers(options): returns members with user details and role names
   - listTeamMembers(teamId): returns team members with user details
   - getUserPermissions(userId, orgId, teamId?): resolves all permissions for a user based on their memberships

4. **API routes** at `src/pages/api/orgs/[orgId]/members/`
   - `index.ts`
     GET — list org members (requires member.manage or org.view)
   - `[memberId].ts`
     PUT — change member role (requires member.manage)
     DELETE — remove member (requires member.remove)
   - `src/pages/api/orgs/[orgId]/teams/[teamId]/members/index.ts`
     GET — list team members (requires team.view)
     POST — add member to team (requires member.invite for team scope)

### Constraints
- Users can have multiple memberships (org-level + multiple team-level)
- Cannot remove the last org_admin from an org
- Org-level roles: org_admin, org_member, viewer
- Team-level roles: team_admin, team_member
- Follow coding-standards.md patterns
```

**Verification:**
- Add member to org — membership created
- Change role — role updated, old/new state in audit log
- Remove last org_admin — returns error
- List members — returns users with roles

---

## Task 2.5 — Project Module

**Implements:** SYS-8 (Create Project)

**What gets built:**
- Schema at `src/lib/modules/projects/project.schema.ts`
- Repository at `src/lib/modules/projects/project.repository.ts`
- Service at `src/lib/modules/projects/project.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/teams/[teamId]/projects/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-8 section)
- `docs/03-modules/project/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-8: Create Project)
- docs/03-modules/project/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the Project module for WiseStackAI, covering SYS-8 (Create Project).

### What to generate

1. **Schema** at `src/lib/modules/projects/project.schema.ts`
   - Interface ProjectDocument:
     { _id, organizationId, teamId, name, slug, description?, status: "active"|"archived", createdBy, createdAt, updatedAt }
   - Interface CreateProjectInput: { name, description? }
   - Collection name constant: "projects"

2. **Repository** at `src/lib/modules/projects/project.repository.ts`
   - Constructor takes Db and orgId
   - findByTeam(teamId, options): paginated list of projects for a team
   - findById(id): single project (scoped to org)
   - create(input): insert with orgId, teamId, createdAt/updatedAt
   - update(id, input): partial update
   - archive(id): set status to "archived"

3. **Service** at `src/lib/modules/projects/project.service.ts`
   - createProject(teamId, input, createdBy): validates name uniqueness within team, generates slug, checks tier project limit, creates project. Audit log.
   - updateProject(projectId, input): validates, updates. Audit log.
   - archiveProject(projectId): sets status. Audit log.
   - listProjects(teamId): returns projects with stats (preset count, dataset count, evaluation count).

4. **API routes** at `src/pages/api/orgs/[orgId]/teams/[teamId]/projects/`
   - `index.ts`
     GET — list projects in team (requires project.read)
     POST — create project (requires project.create)
   - `[projectId].ts`
     GET — get project detail (requires project.read)
     PUT — update project (requires project.update)
     DELETE — archive project (requires project.delete)

### Constraints
- Project name must be unique within the team
- Check tier limit on projects per team
- Projects are archived, not deleted (preserve audit trail)
- Follow coding-standards.md patterns
```

**Verification:**
- Create project — project exists in team
- Create with duplicate name in same team — returns 409
- Archive project — status changed, audit logged
- List projects — returns with stats

---

## Task 2.6 — System Config Module

**Implements:** SYS-9 (Configure System Settings & Feature Flags)

**What gets built:**
- Schema at `src/lib/modules/system-config/system-config.schema.ts`
- Repository at `src/lib/modules/system-config/system-config.repository.ts`
- Service at `src/lib/modules/system-config/system-config.service.ts`
- Seed script at `src/lib/db/seeds/003-system-config.ts`
- API routes at `src/pages/api/admin/config/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-9 section — includes feature flag table)
- `docs/03-modules/system-config/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-9: Configure System Settings & Feature Flags)
- docs/03-modules/system-config/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the System Config module for WiseStackAI, covering SYS-9.

### What to generate

1. **Schema** at `src/lib/modules/system-config/system-config.schema.ts`
   - Interface SystemConfigDocument:
     { _id, key, value, valueType: "string"|"number"|"boolean"|"json",
       scope: "global"|"tier"|"org", scopeId?,
       description, updatedBy, updatedAt }
   - Constants for all default feature flags per tier (from the SYS-9 feature flag table)
   - Constants for platform defaults (evaluation timeout, max concurrent evaluations, rate limits)

2. **Repository** at `src/lib/modules/system-config/system-config.repository.ts`
   - findAll(scope?): list all config entries, optionally filtered by scope
   - findByKey(key, scope?, scopeId?): specific config value
   - upsert(key, value, scope, scopeId?, updatedBy): create or update
   - getFeatureFlags(plan): returns feature flags for a given billing tier

3. **Service** at `src/lib/modules/system-config/system-config.service.ts`
   - getConfig(key, scope?, scopeId?): resolves config with fallback (org → tier → global)
   - setConfig(key, value, scope, scopeId?, updatedBy): validates and upserts. Audit log.
   - getFeatureFlagsForOrg(orgId): loads org's plan, returns merged feature flags
   - isFeatureEnabled(orgId, featureKey): convenience check

4. **Seed script** at `src/lib/db/seeds/003-system-config.ts`
   - Seeds all default feature flags for each tier (from the SYS-9 table)
   - Seeds platform defaults

5. **API routes** at `src/pages/api/admin/config/`
   - `index.ts`
     GET — list all config entries (superadmin only)
     POST — set a config value (superadmin only)
   - `[key].ts`
     GET — get specific config value (superadmin only)
     PUT — update config value (superadmin only)

### Constraints
- Config resolution follows fallback: org-specific → tier-default → global
- All changes logged to audit
- Superadmin only
- Follow coding-standards.md patterns
```

**Verification:**
- Seed default config — all tier feature flags exist
- Get feature flags for "free" tier — returns correct enabled/disabled set
- Override a flag for a specific org — org gets override, others get default

---

## Task 2.7 — Billing Module (Tier Definitions)

**Implements:** SYS-10 (Set Up Billing & Subscription Tiers)

**What gets built:**
- Schema at `src/lib/modules/billing/billing.schema.ts`
- Repository at `src/lib/modules/billing/billing.repository.ts`
- Service at `src/lib/modules/billing/billing.service.ts`
- Seed script at `src/lib/db/seeds/004-billing-tiers.ts`
- API routes at `src/pages/api/orgs/[orgId]/billing/` and `src/pages/api/admin/billing/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-10 section — includes tier limits table)
- `docs/03-modules/billing/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-10: Set Up Billing & Subscription Tiers)
- docs/03-modules/billing/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the Billing module for WiseStackAI, covering SYS-10 (tier definitions and usage tracking).

Note: Stripe integration is deferred. This task sets up tier definitions, usage tracking, and enforcement — not payment processing.

### What to generate

1. **Schema** at `src/lib/modules/billing/billing.schema.ts`
   - Interface BillingAccountDocument:
     { _id, organizationId, plan, tier,
       limits: { maxSeats, maxEvaluationsPerMonth, maxDatasetStorageMb, maxProjectsPerTeam, maxTeams, maxPresets },
       usage: { currentSeats, evaluationsThisMonth, datasetStorageUsedMb },
       stripeCustomerId?, stripeSubscriptionId?,
       status: "active"|"trial"|"past_due"|"cancelled",
       trialEndsAt?, currentPeriodEndsAt?, createdAt, updatedAt }
   - Constants for tier limits (from SYS-10 Tier Limits Reference table):
     free: 2 seats, 1 team, 2 projects/team, 3 presets, 0 datasets, 0 evaluations, 5 recommendations
     team: 10 seats, 3 teams, 10 projects/team, unlimited presets, 5 datasets/100MB, 50 evaluations
     platform: 50 seats, 10 teams, 25 projects/team, unlimited presets, 25 datasets/1GB, 200 evaluations
     enterprise: unlimited everything

2. **Repository** at `src/lib/modules/billing/billing.repository.ts`
   - findByOrg(orgId): get billing account for an org
   - create(orgId, plan): create billing account with tier-appropriate limits
   - updatePlan(orgId, newPlan): change plan and limits
   - incrementUsage(orgId, field, amount): atomically increment a usage counter
   - resetMonthlyUsage(orgId): reset evaluationsThisMonth (for cron job)

3. **Service** at `src/lib/modules/billing/billing.service.ts`
   - createBillingAccount(orgId, plan): creates with correct limits
   - checkLimit(orgId, limitKey): checks if current usage is within limits. Returns { allowed, current, limit, percentUsed }
   - enforceSeatLimit(orgId): called before adding a member
   - enforceTeamLimit(orgId): called before creating a team
   - enforceProjectLimit(orgId, teamId): called before creating a project
   - enforceEvaluationLimit(orgId): called before running an evaluation
   - getBillingStatus(orgId): returns full billing account with usage percentages
   - changePlan(orgId, newPlan): updates plan and limits. Audit log.

4. **Seed script** at `src/lib/db/seeds/004-billing-tiers.ts`
   - Seeds tier limit definitions into systemConfig for reference

5. **API routes**
   - `src/pages/api/orgs/[orgId]/billing/index.ts`
     GET — get billing status for org (requires billing.view)
   - `src/pages/api/admin/billing/[orgId].ts`
     GET — superadmin view of org billing
     PUT — superadmin changes org plan

### Constraints
- Stripe integration is NOT included in this task — just the data model and limit enforcement
- Usage counters use atomic MongoDB operations ($inc)
- Follow coding-standards.md patterns
```

**Verification:**
- Create billing account for "free" tier — correct limits
- Check seat limit at 2/2 — returns { allowed: false }
- Change plan from free to team — limits updated
- Increment evaluation count — usage reflects change

---

## Task 2.8 — API Key Module

**Implements:** SYS-11 (Provision API Keys)

**What gets built:**
- Schema at `src/lib/modules/api-keys/api-key.schema.ts`
- Repository at `src/lib/modules/api-keys/api-key.repository.ts`
- Service at `src/lib/modules/api-keys/api-key.service.ts`
- API routes at `src/pages/api/orgs/[orgId]/api-keys/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-11 section)
- `docs/03-modules/api-key/module-context.md`
- `src/lib/middleware/index.ts`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-11: Provision API Keys)
- docs/03-modules/api-key/module-context.md
- src/lib/middleware/index.ts

## Task
Implement the API Key module for WiseStackAI, covering SYS-11 (Provision API Keys).

### What to generate

1. **Schema** at `src/lib/modules/api-keys/api-key.schema.ts`
   - Interface ApiKeyDocument:
     { _id, organizationId, prefix, hashedKey, label, scope: "system"|"organization",
       permissions: string[], createdBy, revokedBy?, revokedAt?,
       expiresAt?, lastUsedAt?, status: "active"|"revoked"|"expired", createdAt }

2. **Repository** at `src/lib/modules/api-keys/api-key.repository.ts`
   - Constructor takes Db and orgId
   - findByOrg(): list API keys for this org (never returns hashed key)
   - findByHashedKey(hashedKey): for authentication lookups (global query)
   - create(input): inserts key with hashed value
   - revoke(id, revokedBy): sets status, revokedBy, revokedAt
   - updateLastUsed(id): updates lastUsedAt

3. **Service** at `src/lib/modules/api-keys/api-key.service.ts`
   - createApiKey(input): generates cryptographically secure random key, stores only the hash and prefix (first 8 chars). Returns the full key exactly once. Audit log.
   - revokeApiKey(keyId, revokedBy): revokes the key. Audit log.
   - validateApiKey(rawKey): hashes the provided key, looks up by hash, checks status and expiry. Updates lastUsedAt. Returns the key document with org context.
   - listApiKeys(options): returns keys without hash values.

4. **API routes** at `src/pages/api/orgs/[orgId]/api-keys/`
   - `index.ts`
     GET — list API keys for org (requires apikey.create or org.manage)
     POST — create API key (requires apikey.create)
   - `[keyId].ts`
     DELETE — revoke API key (requires apikey.revoke)

5. **Auth middleware update** at `src/lib/middleware/auth.ts`
   - Update `requireAuth` to also check for API key in the Authorization header (Bearer token)
   - If session auth fails, fall back to API key auth
   - If API key is valid, construct a session-like object with the key's permissions and org context

### Constraints
- Full key is returned exactly once at creation — never stored or retrievable
- Only the hashed key is stored in the database
- Key format: `wsk_` prefix + 32 random hex characters
- Follow coding-standards.md patterns
```

**Verification:**
- Create API key — returns full key, only hash stored in DB
- Authenticate with API key — resolves to correct org and permissions
- Revoke key — subsequent auth attempts fail
- List keys — hashed values are never exposed
