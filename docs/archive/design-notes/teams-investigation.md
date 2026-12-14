# Teams: Who Can Create, View, and Assign — Investigation

**Based on:** [module-context.md](./module-context.md), docs in `docs/00-product`, and current codebase.

---

## 1. Who can create a team?

**Per documentation**

- **Auth module context:** `org_admin` has **Manage** on the Team module (create, update, delete, configure).
- **SYS-6** (`docs/00-product/system-use-cases.md`): Actor is **Org Admin**; precondition is `team.create` permission.
- **UC-1.1 / teams** (`docs/00-product/user-stories-by-module.md` §3): Org Admin creates teams and invites members.
- **E2E (0-end2end-tests.md):** F-6 — Org Admin creates team(s) during onboarding.

**In code**

- **POST `/api/orgs/:orgId/teams`** requires `team.create`.
- **ROLE_DEFINITIONS** (`apps/control-plane/src/lib/modules/rbac/rbac.schema.ts`): only **org_admin** (and superadmin) have `team.create`. `org_member` has `team.view` and `project.create` but not `team.create`.
- **Conclusion:** In the current system, only **org_admin** (and superadmin) can create teams. AI/ML Engineer is not granted `team.create` in RBAC, so the doc that says “AI/ML Engineer or Org Admin” for create-team is not implemented.

---

## 2. Why org admin cannot view teams and their memberships

**Root cause:** **org_admin** has `team.create`, `team.manage`, and `team.delete` but **not** `team.view` in `ROLE_DEFINITIONS`.

- **GET `/api/orgs/:orgId/teams`** (list teams) and **GET `/api/orgs/:orgId/teams/:teamId`** (team detail, members) use **`team.view`**.
- So when an org admin (or any client acting on their behalf) calls these endpoints, the permission check fails with 403.

**Consequences**

- **Invite modal:** InviteModal fetches `/api/orgs/${orgId}/teams` to show the team dropdown when inviting with a team role. That request fails for org_admin → team list is empty and org admin cannot assign a user to a team via invite.
- **No dedicated “Teams” page:** There is no `/app/teams` (or similar) in the sidebar. So even after fixing permissions, there is no UI that lists all org teams and their members; that would require a new page.

---

## 3. How teams are created in the current system

1. **During org provisioning (SYS-5)**  
   When an organization is created (e.g. self-service signup or superadmin provisioning), the flow creates a default **“General”** team and the creator gets an org-level membership plus a **team_admin** membership in that team.

2. **After org exists**  
   - **POST `/api/orgs/:orgId/teams`** with `{ name, description? }`.  
   - Requires **`team.create`** (org_admin / superadmin).  
   - Implemented in `apps/control-plane/src/pages/api/orgs/[orgId]/teams/index.ts`; `TeamService.createTeam()` creates the team document and a `team_admin` membership for the creator.

There is no app route that exposes “Create team” in the main nav; onboarding can create a team via the wizard (`OnboardingWizard.svelte`), but there is no standalone “Teams” screen for creating additional teams.

---

## 4. How can an org admin assign a user to a team?

**Intended (per docs)**

- Invite user with a **team-scoped role** (`team_admin` or `team_member`) and **select a team** → invite includes `teamId`; on accept, the user gets a membership in that team (SYS-7).
- Later: “Change user role or reassign teams” (Flow 2.2) — edit user and update team membership.

**Current implementation**

- **Invite path:** InviteModal supports role + team (when role is team-scoped). The API `/api/orgs/:orgId/invites` accepts `teamId` and creates an invite with that team; on accept, a membership is created with that `teamId`. **This path is broken for org_admin** because the modal’s `GET /api/orgs/:orgId/teams` fails (missing `team.view`).
- **Members page:** There is no “Assign to team” or “Add to team” for an **existing** org member. The Members table shows org-level members and their teams (read-only); there is no UI or API to add/change team memberships for an existing user (e.g. “Add this user to Team X”).

**Recommendations**

1. **Fix org admin viewing teams:** Add **`team.view`** to **org_admin** in `ROLE_DEFINITIONS` (and a one-time RBAC seed for existing DBs). Then list teams and team detail (and thus Invite modal team dropdown) work for org_admin.
2. **Optional:** Allow **assigning an existing org member to a team** without a new invite (e.g. “Add to team” on Members page → call an API that creates a team-scoped membership). This would be a new flow; currently only invite + accept creates team membership.

---

## 5. How can a user create or join teams?

**Create**

- **Current:** Only users with **`team.create`** (org_admin / superadmin) can call POST `/api/orgs/:orgId/teams`. So only org admins (and superadmin) can create teams; there is no “engineer can create team” path in RBAC.

**Join**

- **Current:** A user joins a team by **accepting an invite** that has a `teamId` and a team-scoped role. There is no self-service “request to join team” or “browse teams and join” in the codebase.

**Recommendations**

- **Create:** If product wants AI/ML Engineers to create teams, add `team.create` to the appropriate role (e.g. org_member or a dedicated role) and expose “Create team” in the app (e.g. from a Teams page).
- **Join:** Keeping “join only via invite” is consistent with the current design. Any “discover and request to join” would be a new feature (new APIs and UI).

---

## 6. Summary table

| Question | Answer |
|----------|--------|
| Who can create a team? | **Org Admin** (and superadmin). RBAC grants `team.create` only to org_admin. |
| Why can’t org admin view teams? | **org_admin has no `team.view`.** List/detail team APIs require `team.view`, so the check fails. |
| How are teams created? | (1) Default “General” team at org provisioning. (2) POST `/api/orgs/:orgId/teams` (requires `team.create`). |
| How does org admin assign user to team? | **Invite** with team role + team. Broken today because org_admin cannot load teams (no `team.view`). No UI to add existing member to a team. |
| How does a user join a team? | **Accept an invite** that includes a team and team-scoped role. No self-service join. |

---

## 7. Recommended code change (minimal)

- **Add `team.view` to the `org_admin` role** in `ROLE_DEFINITIONS` in `apps/control-plane/src/lib/modules/rbac/rbac.schema.ts`.
- **Add a one-time seed** (e.g. `012-rbac-team-view-org-admin.ts`) that grants `team.view` to `org_admin` for existing deployments, so the Invite modal and any future Teams UI work for org admins without re-running the full RBAC seed.

**Fix applied:** `team.view` was added to `org_admin` in `ROLE_DEFINITIONS` (`apps/control-plane/src/lib/modules/rbac/rbac.schema.ts`) and a one-time seed `012-rbac-team-view-org-admin.ts` was added so existing deployments get the permission. Run seeds (e.g. `npx tsx apps/control-plane/src/lib/db/run-seeds.ts`) to apply. After this, org admins can list teams and see the team dropdown when inviting; a dedicated “Teams” page can be added later if desired.
