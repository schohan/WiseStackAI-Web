# Lessons Learned

## 2026-02-23: Default team creation must include team membership for owner

**Bug:** Org creator got 403 when creating presets immediately after org creation.

**Root cause:** `OrganizationService.createDefaultTeam()` created the "General" team but did NOT add the creator as a `team_admin` member. The `org_admin` role only has `preset.read`, not `preset.create` — team-scoped operations like `preset.create` require a team-level membership (`team_admin` or `team_member`).

**Pattern to watch for:** When creating a resource that implies membership (team, project, etc.), always create the corresponding membership record for the creator. Compare with `TeamService.createTeam()` which correctly calls `createTeamAdminMembership()`.

**Fix:** Added `createTeamAdminMembership()` call in `createOrganization()` to give the owner `team_admin` on the default team.

**Data fix:** Migration `004-backfill-team-scoped-data` assigns null/missing `teamId` on presets, datasets, evaluations, and projects to each org's General team; sets scenario workspace visibility to `team`; creates missing General teams; adds `team_admin` on General for org admins who lacked team membership.

## 2026-06-10: Org-level members need default team membership for workflow access

**Bug:** New `org_member` users saw "No teams available" on login even though the org had a default General team.

**Root cause:** Org-level membership (`teamId: null`) does not grant access to teams. `getAccessibleTeams()` only returns teams where the user has a team-level membership (unless they are `org_admin`). Invites, `addMember`, and `seed-test-users` created org membership without adding `team_member` on General.

**Pattern to watch for:** Any org-scoped membership creation must also call `ensureDefaultTeamMembership()` so workflow screens can resolve an active team.

**Fix:** Added `ensureDefaultTeamMembership` helper; wired into `MembershipService.addMember`, `InviteService.acceptInvite`, seed script, and migration 009 backfill.

## 2026-06-15: Workspace rename forbidden after create for team_member

**Bug:** Users could create a workspace but got 403 Forbidden when renaming it.

**Root cause:** `team_member` and `org_member` had `preset.create` but not `preset.update`. Rename calls `PUT /api/orgs/:orgId/presets/:presetId`, which requires `preset.update`.

**Pattern to watch for:** Any role with `*.create` for a resource users edit in the UI should also include `*.update` unless delete/manage is intentionally restricted (compare `team_member` already having `project.update`).

**Fix:** Added `preset.update` to `team_member` and `org_member` in `rbac.schema.ts`; seed 017 backfills role-permission mappings on existing databases.
