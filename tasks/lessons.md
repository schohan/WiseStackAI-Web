# Lessons Learned

## 2026-02-23: Default team creation must include team membership for owner

**Bug:** Org creator got 403 when creating presets immediately after org creation.

**Root cause:** `OrganizationService.createDefaultTeam()` created the "General" team but did NOT add the creator as a `team_admin` member. The `org_admin` role only has `preset.read`, not `preset.create` — team-scoped operations like `preset.create` require a team-level membership (`team_admin` or `team_member`).

**Pattern to watch for:** When creating a resource that implies membership (team, project, etc.), always create the corresponding membership record for the creator. Compare with `TeamService.createTeam()` which correctly calls `createTeamAdminMembership()`.

**Fix:** Added `createTeamAdminMembership()` call in `createOrganization()` to give the owner `team_admin` on the default team.

**Note:** Existing orgs created before this fix will have owners without default team membership. A data migration may be needed.
