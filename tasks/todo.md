# Active Plan: Workspace → Project + Evaluations Refactor

> **Full plan:** [`tasks/workspace-project-evaluations-plan.md`](./workspace-project-evaluations-plan.md)  
> **Status:** Planning only — do not implement until sign-off on open questions.

## Checklist (high level)

- [ ] Phase 0: Sign-off (custom scenarios v1?, champion per eval?, migration strategy)
- [ ] Phase 1: `presetKind` + migration 007 + relaxed workspace POST API
- [ ] Phase 2: Workspace create form (title, description, team share) + settings creator/visibility
- [ ] Phase 3: Evaluation list on overview + per-evaluation journey (scenario → models → run → report)
- [ ] Phase 4: Deprecate workspace-level `/candidates`, `/evaluate`, `/saved` redirects
- [ ] Phase 5: Production migration + remove preset journey field shims

---

# Active Plan: Evaluation Platform 4-Bucket Architecture

## Preset governance API + UI (2026-05-08)

**Goal:** Align with tier1 + module docs: `PUT .../canonical-dataset`, `POST .../accept-evaluation`, evaluation fields `triggeredByDriftAlertId` / `acceptedForPresetId`; UI for canonical dataset on preset, validated selection on evaluation report.

- [x] Plan: extend `PresetDocument`, repository + service; evaluation schema/repo; two API routes; fix `EvaluationReport` (evaluation-scoped recommendations, not preset registry); `EvaluationResultsDashboard` + `PresetManager` detail governance UX.
- [x] Verify: `pnpm test:run` + `pnpm build`.

---

# Active Plan: Evaluation Platform 4-Bucket Architecture

> **Execution plan (mock-first):** [`tasks/eval-phased-implementation-plan.md`](./eval-phased-implementation-plan.md) — phased sequencing of the work below, with a **mock Execution Plane** at `mocks/execution-plane/` so the web app is testable independently of the Python project. **Phase 0 complete; Phase 1 next.**

## Phase 0 — Contracts + Mock Foundation (DONE)

### Deliverables

- **`contracts/`** — 7 JSON Schemas with versioned `$id` (`eval-run-request`, `execution-status-update`, `trace-event`, `tool-call-payload`, `tool-result-payload`, `evaluation-result`, `sandbox-spawn-request`) + `.checksums.txt` manifest.
- **`scripts/contracts-check.ts`** — sha256 drift detector; runs as `pnpm test:contracts`. Manifest format mirrors `shasum -a 256` so Python CI can consume it directly.
- **`src/lib/modules/cross-service-contracts/`** — zod validators + `parse*` / `safeParse*` helpers + `ContractValidationError` for each of the 7 contracts; barrel `index.ts`.
- **`mocks/execution-plane/`** — standalone Node `http` service (own `package.json`, `tsconfig.json` extending root). Routes: `POST /internal/eval/run`, `POST /internal/eval/cancel`, `GET /internal/eval/status/:run_id`, `GET /healthz`. Bearer auth via `INTERNAL_SERVICE_TOKEN`. In-memory `JobRegistry` with abort-controllers for cooperative cancel. `success-fast` scenario emits `running → completed` + final result envelope. `test-harness.ts` provides programmatic boot for vitest.
- **Root tsconfig** — added `@contracts` / `@contracts/*` path alias so `src/` and `mocks/` import the zod schemas via the same identifier.
- **vitest config** — includes `mocks/**/*.test.ts`; defines `@contracts` resolve alias.
- **Scripts:** `mock:execution-plane`, `dev:full` (web + mock via `concurrently`), `test:contracts`, `check:isolation`.
- **Isolation guard:** `scripts/check-mock-isolation.ts` rejects any `src/` import path that contains `mocks/`.
- **`.env`** — adds `EXECUTION_PLANE_URL`, `INTERNAL_SERVICE_TOKEN`, `CONTROL_PLANE_CALLBACK_URL`, `MOCK_DEFAULT_SCENARIO`, `MOCK_LOG_LEVEL`.
- **Deps:** `zod@^3.25` (runtime), `concurrently@^9.2` (dev).

### Verification

- ✅ `pnpm test:run` — 297 tests pass (26 new contract validators + 5 new mock e2e, 266 pre-existing unchanged).
- ✅ `pnpm test:contracts` — checksum manifest matches all 7 schemas.
- ✅ `pnpm check:isolation` — `src/` does not import from `mocks/`.
- ✅ `pnpm build` succeeds.
- ✅ `pnpm astro check` — zero new errors in Phase-0 files (22 pre-existing test-file errors unchanged).
- ✅ Manual smoke: `pnpm mock:execution-plane` → `curl /healthz` → 200; `curl /internal/eval/run` with valid fixture → 202; without bearer → 401; SIGTERM → clean shutdown.

### Decisions / deferred items

- **Schema codegen** deferred. Hand-mirrored zod schemas + checksum drift detection are sufficient for Phase 0; promote to `datamodel-code-generator` parity check in a later phase if contracts churn.
- **Mock state** intentionally in-memory only (matches the real Execution Plane's stateless design).
- **Phase 0 scenario set:** only `success-fast`. Phase 1 adds `success-slow`, `cancel-while-running`, `fail-invalid-payload` once orchestrator end-to-end lands.

The platform splits across **two projects**. Each has its own implementation plan:

| Side | Plan | Scope |
|---|---|---|
| **Web / Astro** (this repo, `wisestackai-web`) | [`tasks/eval-implementation-plan.md`](./eval-implementation-plan.md) | UI, Astro API, BullMQ orchestrator, trace + metrics + realtime modules |
| **Python services** (separate repo, `wisestackai-api`) | [`python-service-plan/IMPLEMENTATION-PLAN.md`](../python-service-plan/IMPLEMENTATION-PLAN.md) | FastAPI Execution Plane, Docker Sandbox Runtime |

The `python-service-plan/` folder is a **handoff package** — a self-contained set of design docs + mirrored contracts intended to be copied into the Python project as its initial scaffold. See [`python-service-plan/README.md`](../python-service-plan/README.md).

## Shared contracts

The seven JSON Schemas under [`contracts/`](../contracts/) are the **canonical** wire formats between the two projects. They are mirrored into `python-service-plan/contracts/`. Both sides validate inbound and outbound payloads against them. Sync workflow lives in [`contracts/README.md`](../contracts/README.md).

## Per-module specs (web side)

- `contracts/design.md` — cross-service JSON Schemas (canonical)
- `infra/design.md` — local docker-compose stack (Python images pulled from registry; not built here)
- `src/lib/modules/cross-service-contracts/design.md`
- `src/lib/modules/eval-orchestrator/design.md`
- `src/lib/modules/trace-metadata/design.md`
- `src/lib/modules/metrics-aggregation/design.md`
- `src/lib/modules/realtime/design.md`
- `src/components/evaluations/trace/design.md`
- `src/components/evaluations/metrics/design.md`

## Per-service specs (Python handoff package)

- `python-service-plan/README.md` — handoff overview
- `python-service-plan/IMPLEMENTATION-PLAN.md` — Python project's phased plan
- `python-service-plan/contracts/README.md` — mirror of contracts (with sync rules)
- `python-service-plan/contracts/design.md` — Python perspective (Pydantic bindings)
- `python-service-plan/services/execution-plane/design.md`
- `python-service-plan/services/sandbox-runtime/design.md`

## Suggested build order

**Web phases (A → E):** contracts + infra → control plane orchestrator → trace + realtime → metrics + trend UI → production hardening.

**Python phases (1 → 5):** contracts + scaffold → runtime + engine (mock inference) → sandbox runtime → real inference → hardening.

**Sync points:** web Phase A ↔ python Phase 1 (schemas frozen); web Phase B ↔ python Phase 1 (callbacks live); web Phase C ↔ python Phase 3 (real trace events); web Phase D ↔ python Phase 4 (real metrics).

---

# Requirement Summary Documentation

---

# Web Catalog Schema Mapping

## Plan

- [x] **C1** Update the model registry schema to match MongoDB documents written by the Python backend for `providers` and `models`.
- [x] **C2** Allow backend-ingested provider statuses such as `reference` to participate in catalog browsing instead of filtering them out as inactive.
- [x] **C3** Update downstream model registry consumers for backend model status and latency fields.
- [x] **C4** Verify the TypeScript/build surface and document the result.

## Results

- Updated registry collection types for backend provider fields (`website`, `sourceKeys`, `crawlStatus`) and model fields (`modelCategory`, modality support flags, `pricingByModality`, backend latency, `artificialAnalysis`, `inactive` status).
- Changed provider discovery to exclude only `inactive` providers, so backend-ingested `reference` providers can map to model records and the registry no longer returns empty solely because providers are not `active`.
- Updated model status filtering, admin model create/update mapping, and latency consumers to understand backend `medianTimeToFirstTokenSeconds` as p50 milliseconds where the UI expects p50 latency.
- Verification: `npm run build` passes. `npm run astro -- check` still fails on pre-existing unrelated type errors in auth/billing/audit/e2e test areas; no edited catalog files reported new type errors.

---

## Plan

- [x] Review `docs/` product, tier, architecture, and module context/status files.
- [x] Create `docs/requirement-summary.md` as a simplified feature/workflow summary for developers.
- [x] Verify the new summary clearly separates web-app responsibilities from backend-owned execution, reporting, refresh, and integration work.

## Results

- Created `docs/requirement-summary.md` with product overview, ownership split, core workflows, release scope, data objects, backend alignment notes, and module map.
- Confirmed the document calls out backend ownership of evaluation execution, reporting, registry refresh, public configuration, drift scanning, notifications, audit, and persistence while keeping user-facing configuration and review flows in the web app.

---

# Org Removal, Delete-Account Visibility, and Invite-Only Join/Leave

## Plan (from user request)

**Requirements:**

1. **When org admin removes a user from an organization:** System must remove all association of that user from the organization. Organizational users must not have access to the system using the email that was used to invite them (after removal).
2. **Delete account button:** Only users who signed up on their own and set up their own organization **without any other members** (sole member) should see the "Delete account" button. Organizational (invited) users must not see it.
3. **Organizational users:** Must not have control over when they join or leave an organization — only by accepting the invite link from org admin. (No "leave organization" action for org members.)

**Documentation reviewed:** UC-1.10 (Manage Organization Users), UC-1.11 (Delete Own Account), SYS-7 (Invite & Onboard), `docs/00-product/system-use-cases.md` (membership lifecycle, soft delete). **Code reviewed:** `membership.service` (softDeleteMember, removeMember), `app-user-context` (no active-only filter on memberships), `getSettingsUserSummary` (no status filter), DELETE `orgs/[orgId]/members/[memberId]` (removes one membership only), `account/delete.ts` (revokes sessions), settings.astro (DeleteAccountSection always shown), app index (redirect no-org to onboarding).

---

### 1. Remove all associations when org admin removes a user

**Current behavior:** DELETE `/api/orgs/[orgId]/members/[memberId]` soft-deletes a single membership. A user can have multiple memberships in the same org (org-level + team-level); removing one does not remove the user entirely.

**Target behavior:** When org admin removes a user (clicks Remove on any membership row for that user), the system must:
- Soft-delete **all** active memberships for that user in that organization (org-level and all team-level).
- Revoke **all sessions** for that user so they are logged out and cannot use the app until they have an active org again (or are told they have no access).

**Tasks:**

- [x] **R1** In `MembershipService`: add `removeUserFromOrg(userId: ObjectId, ctx: MembershipContext): Promise<{ removedCount: number }>` that finds all active memberships for `userId` in `this.orgId`, soft-deletes each (reuse `softDeleteMember` logic or add batch setStatus to deleted), audits each (or one audit entry "member.remove_user" with list of membership ids), and returns count. Ensure last-org-admin check: if any of the memberships is org_admin, call `ensureNotLastOrgAdmin` before proceeding.
- [x] **R2** In `MembershipRepository`: add method to find all active membership ids for a user in the org, and a method to soft-delete multiple memberships by id (or use existing setStatus in a loop). Alternatively, implement in service by iterating over memberships and calling existing `softDeleteMember` for each (after ensuring we don't leave last org admin).
- [x] **R3** In DELETE handler `pages/api/orgs/[orgId]/members/[memberId].ts`: (1) resolve membership by `memberId` to get `userId`; (2) call `MembershipService.removeUserFromOrg(userId, ctx)` to soft-delete all memberships for that user in the org; (3) revoke all sessions for `userId` (same as in `account/delete.ts`: `db.collection(AUTH_COLLECTIONS.sessions).deleteMany({ userId })`). Return 204. Handle `LastOrgAdminError` (403).
- [ ] **R4** Optional: In team member DELETE `orgs/[orgId]/teams/[teamId]/members/[memberId].ts`: decide whether "remove from team" should only remove that team membership or also remove user from org. Per requirement "remove all association", the org-level remove should cascade; for team-only remove we can keep current behavior (remove one membership). So no change for team member DELETE unless product wants "remove from team" to be team-only (current) and "remove from org" to be the full removal — which is what we get if we only change the org-level members DELETE to removeUserFromOrg + revoke sessions. So R1–R3 apply to org members DELETE; team member DELETE can stay as-is (removes one membership). If the UI only has "Remove" on the org members list (which lists org-level members), then we need to ensure when we DELETE that membership we also remove all other memberships for that user in the org. So R3 uses the membership id to get userId, then removeUserFromOrg(userId).

---

### 2. App context and settings: active memberships only

**Current behavior:** `getAppUserContext` and `getSettingsUserSummary` do not filter by membership status. Deleted/deactivated members would still get org context or appear in settings.

**Tasks:**

- [x] **R5** In `getAppUserContext`: when querying for org membership (`membershipsCollection.findOne({ userId, organizationId: { $exists: true, $ne: null } })`), add filter for active membership only: `$or: [{ status: 'active' }, { status: { $exists: false } }]` (reuse same as RBAC `ACTIVE_MEMBERSHIP_FILTER`). So removed users get no org and will redirect to no-access.
- [x] **R6** In `getSettingsUserSummary`: in the aggregation `$match: { userId }`, add same active-only filter so deleted/deactivated memberships are not listed in "Organizations & teams".

---

### 3. Revoke sessions and no-access for removed users

**Current behavior:** When a user has no org, app index redirects to `/app/onboarding`. Removed users (sessions revoked) who log in again would have no org and land on onboarding.

**Tasks:**

- [x] **R7** Create page `src/pages/app/no-access.astro`: requires auth; uses `getAppUserContext`; if user has org or is superadmin, redirect to `/app`. Otherwise render a simple view (with AppLayout or minimal layout): message "You don't have access to any organization. If you were removed from an organization, contact your admin. You can sign out and use a different account." and a Sign out button/link. No sidebar org-dependent nav needed; minimal layout is acceptable.
- [x] **R8** In `src/pages/app/index.astro`: change redirect when `!ctx.isSuperadmin && !ctx.orgId` from `/app/onboarding` to `/app/no-access`. So removed users (and any user with no org) see the no-access page instead of onboarding. Onboarding remains for invite flow (user lands with invite token and no org yet).
- [ ] **R9** Session revoke is done in R3 (in DELETE member handler after removeUserFromOrg). No separate task.

---

### 4. Delete account button: only for sole-org owners

**Current behavior:** `DeleteAccountSection` is always rendered on Settings → Profile for any authenticated user.

**Target behavior:** Show "Delete account" only when the user is the **sole member** in every organization they belong to. So: (1) user has at least one org; (2) for every org they have an active membership in, that org has exactly one active member (themselves). If they have zero orgs or any org has more than one member, hide the section.

**Tasks:**

- [x] **R10** Add helper (e.g. in `app-user-context.ts` or a small `account-delete.helper.ts`): `canDeleteOwnAccount(db, userId): Promise<boolean>`. Logic: get all active memberships for userId; group by organizationId; for each org, count active members (memberships with that org, status active or missing); if any org has count !== 1, return false; if no orgs, return false; else return true. Use same ACTIVE_ONLY filter for "active memberships" and "count members in org".
- [x] **R11** In `src/pages/app/settings.astro`: call `canDeleteOwnAccount(db, session.user.id)` (or get from a shared context if already loaded). Pass a prop `showDeleteAccount: boolean` to the profile tab content; render `<DeleteAccountSection />` only when `showDeleteAccount === true`. If we don't have a shared helper that runs after getAppUserContext, we can add a second small query in settings.astro for canDeleteOwnAccount.

---

### 5. Organizational users: no leave-org control

**Current behavior:** No "Leave organization" button or API was found in the codebase. Users join only via invite acceptance.

**Tasks:**

- [x] **R12** Confirm there is no "Leave organization" or "Leave org" link/button in the UI (settings, profile, or elsewhere). If any exists, remove it so that organizational users cannot leave on their own; only org admin can remove them. (Search for "leave", "leave org", "remove myself".) Document in plan that we do not add leave-org for org members; join/leave is controlled by org admin via invite and remove.

---

### 6. Documentation and verification

- [x] **R13** Update docs: UC-1.10 / UC-1.11 behavior documented in `docs/00-product/user-stories-by-module.md` §4 (soft-delete memberships, session revoke, delete-account visibility).
- [x] **R14** Verification: (1) As org admin, remove a user from org → user has no org memberships and all sessions revoked; user logs in again → lands on no-access. (2) User who is sole member in one org sees Delete account; user in org with 2+ members does not. (3) No leave-org action for org members. (4) Build and any existing membership/auth tests pass.

---

## Summary checklist

| ID   | Task |
|------|------|
| R1   | MembershipService.removeUserFromOrg(userId) — soft-delete all memberships for user in org |
| R2   | MembershipRepository support (find all active by user+org, batch soft-delete or loop) |
| R3   | DELETE org member API: get userId from membership, removeUserFromOrg, revoke sessions |
| R4   | Team member DELETE unchanged (optional; keep single-membership remove for team) |
| R5   | getAppUserContext: filter memberships by active status only |
| R6   | getSettingsUserSummary: filter memberships by active status only |
| R7   | Create /app/no-access page (message + sign out) |
| R8   | App index: redirect no-org to /app/no-access |
| R9   | Sessions revoke in R3 |
| R10  | canDeleteOwnAccount(db, userId) helper |
| R11  | Settings: show DeleteAccountSection only when canDeleteOwnAccount |
| R12  | Confirm no leave-org UI; document policy |
| R13  | Update tier1 use-case docs (UC-1.10, UC-1.11) |
| R14  | Verification and build |

## Results

- **R1–R3:** `MembershipService.removeUserFromOrg(userId, ctx)` soft-deletes all active memberships for the user in the org (with last-org-admin check and audit `member.remove_user`). DELETE `/api/orgs/[orgId]/members/[memberId]` resolves the membership to get `userId`, calls `removeUserFromOrg`, then revokes all sessions for that user.
- **R5–R6:** `getAppUserContext` and `getSettingsUserSummary` now filter by active membership only (`ACTIVE_MEMBERSHIP_FILTER`).
- **R7–R8:** New page `/app/no-access` with message and sign out; app index redirects no-org users to `/app/no-access` instead of onboarding.
- **R10–R11:** `canDeleteOwnAccount(db, userId)` in app-user-context; Settings shows `DeleteAccountSection` only when `showDeleteAccount` is true.
- **R12:** Confirmed no leave-org UI (search for "leave", "leave org", "remove myself" found only unrelated matches).
- **R13:** UC-1.10 and UC-1.11 captured in `user-stories-by-module.md` §4.

---

# Superadmin: User Flows, Use Case, and Audit Nav

## Plan (from user request)

1. **User flow file for superadmin** — Ensure superadmin user flows document tenant detail page actions and tenant audit. User flows live in `docs/01-a-user-flows/` (superadmin-user-flows.md already existed).
2. **Use case** — Add a use case for superadmin to add/manage/activate/deactivate/add-credits from `app/admin/tenants/<id>`.
3. **Navigation** — Add a new nav link after "Tenants" for superadmin to view audit data for tenants; add placeholder page for `/app/admin/audit`.

### Tasks

- [x] **S1** Add Flow 1.2 "Manage Tenant from Detail Page" (edit, activate, deactivate, add credits) and Flow 6.1 "View Audit Data for Tenants" to `docs/01-a-user-flows/superadmin-user-flows.md`; renumber existing Flow 1.2 → 1.3 (Suspend/Deactivate) and section 6 → 7 (System users); update summary table.
- [x] **S2** Add UC-0.5 "Manage Tenant from Detail Page" to `docs/01-product/use-cases.md` (Tier 0); update Persona-to-Tier table for Superadmin.
- [x] **S3** In `AppLayout.astro`: replace single `adminNavItem` with `adminNavItems` array (Tenants, Audit); render both in sidebar after separator. Create `src/pages/app/admin/audit.astro` with superadmin check and placeholder content.
- [x] **S4** Update `docs/01-a-user-flows/README.md` summary for Superadmin to mention tenant detail management and tenant audit.

## Results

- **User flows:** Flow 1.2 (Manage tenant from detail), Flow 1.3 (Suspend/deactivate), Flow 6.1 (View audit data for tenants), Flow 7.1 (System users). Summary table updated.
- **Use case:** UC-0.5 added; Persona-to-Tier map updated.
- **Nav:** Sidebar shows Tenants then Audit for superadmin; `/app/admin/audit` placeholder page with superadmin redirect.
- **README:** Superadmin row in README updated.

## Verification

- `npm run build` (optional): run to confirm no regressions.
- Docs are consistent: user-stories-by-module ↔ system-use-cases ↔ README.

---

# Membership Module — Gaps Implementation

## Plan (from docs/03-modules/membership)

**Sources:** `docs/03-modules/membership/implementation-status.md`, `docs/03-modules/membership/module-context.md`.

**Gaps identified:**

| Gap | Description | Resolution |
|-----|-------------|------------|
| Invite acceptance creates membership | Invite service uses direct `insertOne`; bypasses MembershipService; **no `updatedAt` set** (schema expects it). | Use `MembershipRepository.create()` from InviteService so document shape and timestamps are centralized. Invite module continues to own flow and audit `member.accept`. |
| Document structure | Repository `create` sets both timestamps; invite direct insert may omit `updatedAt`. | Same fix: single code path for creating membership documents. |

**Out of scope (per implementation-status):** POST add org member (design: org members via invite only); GET team members (implemented); seat limits (billing); `member.accept` audit (invite owns it). No new endpoints or UI.

### Tasks

- [x] **M1** In `invite.service.ts` `acceptInvite`: replace direct `db.collection("memberships").insertOne(...)` with `MembershipRepository.create()`. Instantiate repo with `(db, invite.organizationId)`, call `create({ userId, roleId: role._id, teamId: invite.teamId ?? null })`. Add import for `MembershipRepository` from membership module; remove `MembershipDoc` import from rbac if no longer needed.
- [x] **M2** Update `docs/03-modules/membership/implementation-status.md`: in "Gaps: Design vs Implementation", mark "Invite acceptance creates membership" and "Document structure" as resolved; add note that invite flow now uses `MembershipRepository.create` for consistent timestamps and document shape.
- [x] **M3** Verification: run invite tests (`invite.test.ts`); optionally add assertion that created membership has `updatedAt`; run `npm run build`.

## Summary checklist

- [x] M1 Invite acceptance uses MembershipRepository.create
- [x] M2 implementation-status.md updated
- [x] M3 Tests and build pass

---

# Admin Module — Superadmin Tenant Management UI

## Plan (superadmin-only; visible only to superadmin users)

**Context:** `docs/03-modules/auth/module-context.md`, `docs/03-modules/admin/implementation-status.md`. Admin APIs already exist: GET/POST `/api/admin/organizations`, GET/PUT `/api/admin/organizations/[orgId]`, suspend/activate, GET `/api/admin/billing/[orgId]`, PUT change plan. All require superadmin.

**Scope:** UI for superadmin to view and manage tenants (organizations), view usage, member counts, billing. **Only visible to users with superadmin role.**

### 1. Access control and navigation

- [ ] **1.1** Create admin area route(s) under `/app/admin/` (e.g. `/app/admin/tenants` as main tenant list). Each page: require session → `getAppUserContext` → if `!ctx.isSuperadmin` redirect to `/app` (or 404). No client-only guard; server-side redirect is the enforcement (API already enforces superadmin).
- [ ] **1.2** In `AppLayout.astro`: add a nav item (e.g. "Admin" or "Tenants") that is **only rendered when `isSuperadmin === true`**. Use same pattern as existing nav (icon + label). Link to `/app/admin/tenants` (or chosen path). Place it at the bottom of the sidebar or in a distinct "Admin" section so it’s clear it’s superadmin-only.

### 2. Tenant list page

- [ ] **2.1** Page: `src/pages/app/admin/tenants.astro` (or `app/admin/index.astro`). Uses AppLayout with `isSuperadmin={true}`. Pass any needed props (e.g. `title`) to layout.
- [ ] **2.2** Svelte component (e.g. `TenantList.svelte` or `AdminTenantList.svelte`): fetches `GET /api/admin/organizations?limit=&offset=&search=`. Display a table (or card list) with: **name**, **slug**, **status**, **plan**, **member count**, **billing status** (from API). Support **search** (query param) and **pagination** (limit/offset). Each row links to tenant detail (e.g. `/app/admin/tenants/[orgId]`).
- [ ] **2.3** "New tenant" (provision) button that opens a form (modal or inline): **name**, **slug**, **plan**, **ownerEmail**. On submit: `POST /api/admin/organizations` with JSON body; on success refresh list or navigate to new org detail; on conflict/validation show error (e.g. slug conflict, validation message).

### 3. Tenant detail page

- [ ] **3.1** Page: `src/pages/app/admin/tenants/[orgId].astro`. Server-side: resolve session and `getAppUserContext`; if not superadmin redirect. Load org id from params; optionally pre-fetch org detail server-side for SSR or leave to client.
- [ ] **3.2** Svelte component (e.g. `TenantDetail.svelte`): fetches `GET /api/admin/organizations/[orgId]` and optionally `GET /api/admin/billing/[orgId]`. Display: **name**, **slug**, **status**, **plan**, **member count**, **team count**, **billing** (plan, status, credit balance if exposed by billing API). Show **Suspend** / **Activate** based on status; call `PUT .../organizations/[orgId]/suspend` or `.../activate`, then refresh. **Assume org**: link or button that calls `POST /api/superadmin/assume-org` with `{ organizationId: orgId }` then redirects to `/app` (existing assume-org flow). Optional: **Edit** (e.g. name, settings, plan) via `PUT /api/admin/organizations/[orgId]` and optional plan change via `PUT /api/admin/billing/[orgId]` if needed.

### 4. Verification and docs

- [ ] **4.1** Manual verification: as superadmin, open Admin → Tenants; see list with usage/member counts; search and paginate; create tenant; open detail; suspend/activate; assume org. As non-superadmin, confirm Admin nav item is hidden and direct URL `/app/admin/tenants` redirects to `/app`.
- [ ] **4.2** Update `docs/03-modules/admin/implementation-status.md`: add "Tenant management UI" under Implemented Capabilities; list new pages and components; note "Superadmin-only; nav and pages visible only when user has superadmin role."

## Summary checklist

- [ ] 1.1 Admin route(s) + server-side superadmin redirect
- [ ] 1.2 AppLayout nav item for Admin (superadmin only)
- [ ] 2.1 Tenant list page (Astro)
- [ ] 2.2 Tenant list component (fetch, table, search, pagination, link to detail)
- [ ] 2.3 Provision form (New tenant: name, slug, plan, ownerEmail → POST)
- [ ] 3.1 Tenant detail page (Astro)
- [ ] 3.2 Tenant detail component (info, member/team counts, billing, Suspend/Activate, Assume org)
- [ ] 4.1 Manual verification (superadmin vs non-superadmin)
- [ ] 4.2 Update implementation-status.md

---

# Admin Module — Gaps & Enhancement Implementation

## Plan (from implementation-status.md + Enhancement Context)

**Gaps to implement:**

- [x] **G1** Fix tier vs plan in `admin.service`: org documents use `plan`; service currently reads `org.tier` (undefined) and defaults to `"free"`. Use `org.plan` and expose as `plan` in list/detail responses.
- [x] **G2** PUT `/api/admin/organizations/[orgId]`: Expose org update for superadmin (delegate to `OrganizationService.updateOrganization`).
- [x] **G3** PUT `/api/admin/organizations/[orgId]/suspend`: Add route; delegate to `OrganizationService.suspendOrganization`.
- [x] **G4** PUT `/api/admin/organizations/[orgId]/activate`: Add `activateOrganization` to `OrganizationService` (call `repo.updateStatus(orgId, "active")` + audit), then add route.
- [x] **G5** GET `/api/admin/users`: List all users (paginated, superadmin-only); use `AUTH_COLLECTIONS.users`, return safe fields (id, email, name, createdAt, etc.).
- [x] **G6** DELETE `/api/admin/config/[key]`: Add `deleteConfig` to `SystemConfigService` (repo.delete + audit), then DELETE handler in `config/[key].ts` (scope/scopeId query params to identify entry).

**Enhancement Context (implement):**

- [x] **E1** Path naming: Add alias routes under `/api/admin/orgs` so design spec path is supported: `orgs/index.ts`, `orgs/[orgId]/index.ts`, `orgs/[orgId]/suspend.ts`, `orgs/[orgId]/activate.ts` that delegate to same logic as `organizations/*`.
- [x] **E2** Tier vs plan: Covered by G1.
- [x] **E3** Config DELETE: Covered by G6.

**Explicitly not implementing (Future Enhancements):**

- User impersonation (`POST /api/admin/impersonate/:userId`); assume-org remains org-level only.

## Results

- **admin.service**: `OrganizationSummary` and `OrganizationDetail` now use `plan` (from `org.plan`); added `listUsers` with pagination and search.
- **OrganizationService**: Added `activateOrganization(orgId, ctx)` with audit action `org.activate`; audit schema extended with `org.activate`.
- **Admin org routes**: PUT update on `organizations/[orgId]/index.ts`; suspend and activate at `organizations/[orgId]/suspend.ts` and `activate.ts`. Same routes under `orgs/` as aliases. Dynamic segment is folder `[orgId]/` with `index.ts` so suspend/activate can coexist.
- **GET /api/admin/users**: New route and `listUsers` in admin.service; paginated, optional search.
- **DELETE /api/admin/config/[key]**: `SystemConfigService.deleteConfig` (repo.delete + audit); DELETE handler with scope (required) and scopeId (for tier/org).
- **implementation-status.md**: Updated with new endpoints, code structure, resolved gaps, and enhancement context.

## Verification

- Build: `npm run build` completes successfully.
- All new/updated admin routes require superadmin.
- PUT update/suspend/activate use `OrganizationService` and audit.
- GET users returns paginated list from auth users collection.
- DELETE config removes entry and logs audit.
- `/api/admin/orgs` and `/api/admin/organizations` both work for list/detail/update/suspend/activate.

---

# Auth Module — Gaps & Enhancement Implementation (Plan — Pending Approval)

**Sources:** `docs/03-modules/auth/module-context.md`, `docs/03-modules/auth/implementation-status.md`.  
**Scope:** Implement gaps from "Gaps: Design vs Implementation"; implement from "Enhancement Context" where actionable. **Do NOT** implement "Future Enhancements" (none listed in auth impl-status).

## Gaps to Implement

1. **Email verification**
   - Create **interface** `IEmailVerificationService` in `src/lib/modules/auth/` with methods: `sendVerificationEmail(params: { user, url, token }, request?: Request): Promise<void>` (and optionally `verifyToken(token: string): Promise<{ userId: string } | null>` if needed for future).
   - Create **mock implementation** `MockEmailVerificationService` that no-ops (or logs in dev).
   - Wire auth to use the interface (dependency injection or getter) so that when Better Auth email verification plugin is added later, it can call the real implementation. For now: add `emailVerification: { sendVerificationEmail: async (data, req) => { await emailVerificationService.sendVerificationEmail(data, req); } }` only if we inject the service; otherwise document the integration point and keep mock in place without enabling `sendOnSignUp` so behavior is unchanged.
   - **Deliverables:** `auth/email-verification.interface.ts`, `auth/mock-email-verification.service.ts`, optional wiring in `auth.ts` with mock (or doc comment in auth.ts pointing to interface).

2. **Platform-specific user fields**
   - Add Better Auth `user.additionalFields` in `src/lib/auth.ts` for platform-specific fields (e.g. `timezone`, `locale`, or a minimal set per product docs). Extend `UserDocument` in `auth.schema.ts` to include these fields so application code can type them.
   - **Deliverables:** `auth.ts` updated with `user: { additionalFields: { ... } }`; `auth.schema.ts` extended; run/mention migrations if required.

3. **Auth state usage**
   - Switch client components to use centralized auth state from `auth-state.svelte.ts` instead of calling `authClient.getSession()` directly.
   - **Components to update:** `NavbarAuth.svelte` (use `initAuthState`, `getAuthState` / `getUser`, `refreshAuthState`; remove direct `authClient.getSession()`). Optionally `LoginForm.svelte` / `RegisterForm.svelte` to call `refreshAuthState()` after sign-in/sign-up success so navbar and other consumers see updated state without full reload (already redirecting; optional).
   - Ensure auth state is initialized once at app shell (e.g. root layout or a top-level client component that mounts early). If no single shell, call `initAuthState()` from `NavbarAuth.svelte` on mount so session is fetched once.
   - **Deliverables:** `NavbarAuth.svelte` uses auth-state; `initAuthState()` invoked at app entry (layout or NavbarAuth); no duplicate session fetches.

4. **Invite flow integration**
   - **Register page & form:**  
     - `register.astro`: Read `email` and `invite` from URL search params; pass to `RegisterForm` as props.  
     - `RegisterForm.svelte`: Accept optional props `prefillEmail?: string`, `inviteToken?: string`. Pre-fill email field when `prefillEmail` is set; after successful `signUp.email`, if `inviteToken` is present, call `POST /api/invites/[token]` (with cookies) then redirect to `/app/onboarding` (or `/app`). If no invite token, keep current redirect to `/app/onboarding`.
   - **Invite acceptance entry point:**  
     - Add page `src/pages/invites/[token].astro` (or `accept-invite/[token].astro`): Server-side fetch `GET /api/invites/[token]` (or use InviteService in Astro); if token invalid/expired, show error. If valid and user not authenticated, redirect to `/register?email={inviteEmail}&invite={token}`. If valid and user authenticated, either show "Accept" button that POSTs to `/api/invites/[token]` then redirects to `/app`, or auto-POST accept then redirect (simpler UX).
   - **Login redirect for invite:**  
     - If user lands on invite page and is not logged in, redirect to register with email+invite. If we want "existing user: login then accept", add `/login?redirect=/invites/[token]` and have login page after success redirect to `redirect` param; invite page then auto-accepts when opened with session. Optional for this phase: add `redirect` support to `login.astro` and `LoginForm.svelte`.
   - **Deliverables:** `register.astro` and `RegisterForm.svelte` support email + invite params and post-registration accept; new invite acceptance page; optional login redirect for invite flow.

## Enhancement Context (actionable only)

- **Token secret validation:** In production, fail fast if `BETTER_AUTH_SECRET` is missing or equals default. Add check in `src/lib/auth.ts` (or `config.ts`) when `getAuth()` is first called in production: if `auth.secret === "change-this-in-production"` and `isProduction`, throw or log error and refuse to start. **Deliverable:** One-time check in auth init or config.

- **MongoDB transactions, social providers, sign-out redirect, user collection global, Enterprise SAML:** No code changes; these are already as described (informational).

## Explicitly Out of Scope

- **Future Enhancements** section: Not present in auth implementation-status; nothing to skip.
- **Enterprise SAML/OIDC:** Tier 3; do not implement.

## Summary Checklist (for approval)

- [x] **G1** Email verification: interface + mock service (+ optional wiring in auth.ts).
- [x] **G2** Platform-specific user fields: Better Auth `additionalFields` + schema extension.
- [x] **G3** Auth state usage: NavbarAuth (and app shell) use auth-state.svelte.ts.
- [x] **G4** Invite flow: register/RegisterForm email+invite params, post-registration accept, invite acceptance page; optional login redirect.
- [x] **E1** Enhancement: Production check for BETTER_AUTH_SECRET.

**Done.** Implemented in order G1 → G2 → G3 → G4 → E1; updated `docs/03-modules/auth/implementation-status.md`; build passes.

---

# Phase M3 — Auth & Conversion

## Plan

- [x] **M3.1** Login page: `LoginForm.svelte` + `login.astro`
- [x] **M3.2** Register page: `RegisterForm.svelte` + `register.astro`
- [x] **M3.3** Auth-aware navigation: `NavbarAuth.svelte` + update `Navbar.astro` & `NavbarMobile.svelte`
- [x] **Layout** Add optional `title` prop to `Layout.astro` for auth pages

## Results

- **Login**: `/login` — email/password + OAuth (Google, GitHub, X). SSR redirect to `/app` if already logged in. `export const prerender = false` so session check has headers.
- **Register**: `/register` — name, email, password, confirm password, password strength indicator, same OAuth. Terms/Privacy links. SSR redirect when authenticated.
- **Navbar**: Desktop CTA replaced with `<NavbarAuth client:load />`. Mobile menu CTA replaced with `<NavbarAuth vertical />`. Loading skeleton to avoid layout shift; authenticated state shows "Go to Dashboard" with optional avatar/initial.
- **Build**: `npm run build` completes successfully.

## Verification

- Login/register pages load; forms use Better Auth client (`signIn.email`, `signUp.email`, `signIn.social`).
- Auth pages set `prerender = false` so session redirect works in server mode.
- Navbar and mobile menu show auth-appropriate CTAs.

---

# Footer-Linked Pages (FP.0–FP.9)

## Plan

- [x] **FP.0** Verify feature anchors: `id="model-registry"`, `id="evaluations"`, `id="drift-monitoring"` on `/features`
- [x] **FP.1** Documentation landing: `docs/index.astro`
- [x] **FP.2** API Reference: `docs/api.astro`
- [x] **FP.3** Changelog: `changelog.astro`
- [x] **FP.4** Status: `status.astro`
- [x] **FP.5** Careers: `careers.astro`
- [x] **FP.6** Contact: `contact.astro`
- [x] **FP.7** Partners: `partners.astro`
- [x] **FP.8** Cookie Policy: `cookies.astro`
- [x] **FP.9** Acceptable Use: `acceptable-use.astro`

## Results

- **Feature anchors**: Added a small anchor block in `features.astro` (Section `id="tiers"`) with `#model-registry`, `#evaluations`, `#drift-monitoring` so footer links scroll to the tiers section.
- **New pages**: All use `MarketingLayout`, `Section`/`SectionHeading`/`Container` where specified; legal pages use `Container` + `max-w-3xl` + `mkt-prose` like `terms.astro`/`privacy.astro`.
- **Build**: `npm run build` completes; all new routes prerender.

---

# Phase 3 — Task 3.2: Model Registry API + UI

## Plan

- [x] **Schema** — Add `ModelFilters`, `PaginatedModels`, `ModelWithProvider`, error classes to `model-registry.schema.ts`
- [x] **Repository** — `model-registry.repository.ts` with paginated/filtered queries + superadmin CRUD
- [x] **Service** — `model-registry.service.ts` with `browseModels`, `getModelDetail`, `compareModels`, admin methods + audit logging
- [x] **Browse APIs** — `GET /api/models`, `GET /api/models/[modelId]`, `GET /api/models/compare`, `GET /api/providers`
- [x] **Admin APIs** — `POST /api/admin/models`, `PUT /api/admin/models/[modelId]`, `DELETE /api/admin/models/[modelId]`
- [x] **Registry page** — `src/pages/app/registry.astro` with auth check + `RegistryBrowser` Svelte island
- [x] **FilterSidebar** — Provider, capability, price, compliance, benchmark filters
- [x] **ModelCard** — Model summary card with badges and key metrics
- [x] **ModelDetail** — Full model profile slide-over panel
- [x] **RegistryBrowser** — Orchestrator: search, filters, sort, grid/list view, pagination

## Results

- **Backend**: Repository with dynamic MongoDB filter building (provider, capabilities, price, context window, benchmarks, compliance, status, search). Service joins provider details onto models. Admin methods have audit logging.
- **API routes**: 7 routes total — 4 browse (auth-only) + 3 admin (superadmin). Follows existing middleware pattern.
- **Frontend**: 4 Svelte 5 components using `$state`, `$derived`, `$effect`. Responsive layout, dark mode, grid/list toggle, debounced search, pagination.
- **Audit**: Added `model.create`, `model.update`, `model.deprecate` actions to audit schema.
- **Build**: `astro check` passes with zero new errors or warnings.

---

# Phase 3 — Task 3.5: Preset Module

## Plan

- [x] **Schema** — `preset.schema.ts`: PresetDocument, requirements sub-types, input types, error classes, tier limits, task type constants
- [x] **Repository** — `preset.repository.ts`: CRUD, findByTeam, findByOrg, findAccessible, countByOrg, findByNameInTeam
- [x] **Service** — `preset.service.ts`: createPreset, updatePreset, deletePreset, clonePreset, matchPresetToModels, tier limit enforcement, audit logging
- [x] **API routes** — `index.ts` (GET list, POST create), `[presetId].ts` (GET detail + matches, PUT update, DELETE), `match.ts` (GET re-match), `clone.ts` (POST clone)
- [x] **Presets page** — `presets.astro` with auth check + PresetManager island
- [x] **PresetManager** — List/detail/editor view orchestrator with card grid, delete/clone modals
- [x] **PresetEditor** — Full form: basic info, task type, performance, budget, compliance, providers, deployment
- [x] **PresetMatchResults** — Ranked model matches with full/partial split, fit scores, unmet criteria
- [x] **AppLayout nav** — Added Presets nav item (adjustable sliders icon)

## Results

- **Backend**: Schema with full requirement shape (performance, latency, budget, compliance, providers, deployment). Repository with org-scoped queries. Service with weighted matching algorithm (task type 25%, performance 20%, budget 15%, compliance 15%, context 10%, providers 5%, deployment 5%, latency 5%). Tier limits enforced (free: 3, team+: unlimited).
- **API routes**: 4 routes — list/create, detail+matches/update/delete, re-match, clone. All follow existing middleware pattern (auth → tenant context → permission → business logic → response).
- **Frontend**: 3 Svelte 5 components using `$state`, `$derived`, `$effect`. Card grid for presets, multi-section form editor, match results with full/partial split and unmet criteria highlighting.
- **Audit**: Uses existing `preset.create`, `preset.update`, `preset.delete` actions.
- **RBAC**: Uses existing `preset.create`, `preset.read`, `preset.update`, `preset.delete` permissions.
- **Build**: `astro check` passes with zero new errors.

---

# Phase 4 — Task 4.2: Enforce Credits in Evaluation Run

## Plan

- [x] **Credit estimate** — `EvaluationService.estimateCreditCost(modelCount, sampleCount)` (1 credit per model×sample); `getEstimatedCreditCost(evaluationId)` for UI
- [x] **Pre-run check** — Before starting run: load version/samples, compute cost; if balance < cost throw `InsufficientCreditsError`; reserve credits via `deductCredits(..., "evaluation_run", { evaluationId })`
- [x] **Deduction on success** — Credits already deducted at start (reserve); usage record linked to evaluation id
- [x] **Refund on failure** — In runEvaluation catch block: if creditCost > 0, `addCredits(cost, "refund", { referenceId: evaluationId })`
- [x] **Run API** — Handle `InsufficientCreditsError`: return 402 with `code: "INSUFFICIENT_CREDITS"`, `balance`, `required`; optional `lowBalanceWarning` and `balanceAfterRun` when balance < threshold after success
- [x] **Estimate API** — GET `.../evaluations/[evaluationId]/estimate` returns `{ estimatedCredits, modelCount, sampleCount }`
- [x] **Tests** — `evaluation-run-credits.test.ts`: estimateCreditCost, getEstimatedCreditCost, insufficient credits throws, success deducts and usage history, refund on failure, zero cost runs without deducting

## Results

- **Service**: BillingRepository integrated in EvaluationService. Credit cost = models × samples (configurable via CREDITS_PER_MODEL_SAMPLE). Reserve-at-start pattern: deduct before "running", refund in catch on failure. `getEstimatedCreditCost()` for UI.
- **API**: Run route returns 402 with INSUFFICIENT_CREDITS when balance < required; success response may include `lowBalanceWarning` and `balanceAfterRun` when balance < 10. New GET `.../estimate` for Flow 2.2.
- **Verification**: Running an evaluation blocks when insufficient credits with clear error; after run balance decreases and usage history shows the run with evaluationId; failed run refunds credits. All 7 new tests pass.

---

# Phase 3 — Task 3.9: Evaluation Module

## Plan

- [x] **Schema** — `evaluation.schema.ts`: EvaluationDocument, EvaluationResultDocument, EvaluationConfig, EvaluationSummary, input types, error classes, tier limits, available metrics
- [x] **Repository** — `evaluation.repository.ts`: findByTeam, findByProject, findById, create, updateStatus, saveSummary, saveRecommendations, saveResults (bulk), getResults (paginated), countThisMonth
- [x] **Service** — `evaluation.service.ts`: createEvaluation, runEvaluation (mock scores), getEvaluationReport, getResults, cancelEvaluation, listEvaluations, mock engine, summary computation, audit logging
- [x] **API routes** — `index.ts` (GET list, POST create), `[evaluationId].ts` (GET detail, DELETE cancel), `[evaluationId]/run.ts` (POST trigger), `[evaluationId]/results.ts` (GET per-sample)
- [x] **Evaluations page** — `evaluations.astro` with auth check + EvaluationManager island
- [x] **EvaluationManager** — List view with status badges, model/metric counts, cancel modal, navigation to setup/report
- [x] **EvaluationSetup** — 4-step wizard: select models, select dataset, configure metrics/params, review & run
- [x] **EvaluationReport** — Summary tab (model rankings table, stats), Per-Model tab (scores + latency/cost), Per-Sample tab (expandable rows), embedded RecommendationView, CSV export
- [x] **Audit schema** — Added `evaluation.create` and `evaluation.cancel` actions

## Results

- **Backend**: Schema with two collections (evaluations, evaluationResults). Repository with org-scoped queries and bulk result insertion. Service with mock evaluation engine generating realistic random scores per metric per model per sample, composite scoring with hallucinationRate inversion, model ranking. Tier limits enforced (free: 0, team: 50, platform: 200, enterprise: unlimited).
- **API routes**: 4 routes following existing middleware pattern (auth → tenant context → permission → service → response). Proper error handling with custom error classes.
- **Frontend**: 3 Svelte 5 components using `$state`, `$derived`, `$effect`. Step wizard for setup, tabbed report with rankings/per-model/per-sample views, CSV export, embedded RecommendationView for preset-linked evaluations.
- **Audit**: Added `evaluation.create` and `evaluation.cancel` to existing audit actions array.
- **RBAC**: Uses existing `evaluation.run` and `evaluation.read` permissions.
- **Lints**: All 10 new files pass lint checks with zero warnings. TypeScript type check shows no new errors.

---

# Phase 3 — Task 3.10: Share & Export Evaluation Results

## Plan

- [x] **Schema** — Added `SharedWith` interface, `ShareEvaluationInput` type, `sharedWith` field on `EvaluationDocument`
- [x] **Audit schema** — Added `evaluation.share` and `evaluation.export` actions
- [x] **Repository** — Added `addSharedWith`, `getSharedWith`, `findSharedWithUser` to `evaluation.repository.ts`
- [x] **Service** — Added `exportAsCSV`, `exportAsJSON`, `shareEvaluation`, `getSharedWith` to `evaluation.service.ts`
- [x] **Export API** — `[evaluationId]/export.ts` (GET with `?format=csv|json`, Content-Disposition download headers)
- [x] **Share API** — `[evaluationId]/share.ts` (GET shared-with list, POST share with userIds)
- [x] **ExportMenu** — `ExportMenu.svelte`: dropdown with CSV and JSON export options, triggers server-side download
- [x] **ShareModal** — `ShareModal.svelte`: modal with org member picker, search filter, already-shared list
- [x] **Report integration** — Replaced client-side CSV export in `EvaluationReport.svelte` with `ExportMenu` + added `Share` button with `ShareModal`

## Results

- **Backend**: `SharedWith` interface on evaluation schema. Repository with `$addToSet` for deduplicating shared entries. Service with server-side CSV/JSON export (model name resolution via loadModels) and share functionality with org membership validation. Audit logging on share and export actions.
- **API routes**: 2 new routes following existing middleware pattern (auth → tenant context → permission → service → response). Export returns `Content-Disposition: attachment` for file downloads. Share validates userIds are active org members.
- **Frontend**: `ExportMenu.svelte` (dropdown with CSV/JSON options) and `ShareModal.svelte` (member picker with search, already-shared list, checkbox selection). Both use Svelte 5 runes. Integrated into `EvaluationReport.svelte` header replacing the old client-side CSV button.
- **Audit**: Added `evaluation.share` and `evaluation.export` to audit actions.
- **Lints**: All new/modified files pass lint checks. `astro check` shows no new errors.

---

# Phase 3 — Task 3.11: Decision History

## Plan

- [x] **Service** — `decision-history.service.ts`: getDecisionHistory (paginated, filtered), getDecisionDetail (full evaluation + recommendations), searchDecisions (model name, preset name, date range, team member)
- [x] **API routes** — `decisions/index.ts` (GET list with filters), `decisions/[evaluationId].ts` (GET detail)
- [x] **Page** — `decisions.astro` with auth check + DecisionHistory island
- [x] **DecisionHistory** — Chronological log with filters (date range, team, model, search text), click to expand
- [x] **DecisionDetailView** — Full decision context: all three recommendations, which was chosen and why, timeline
- [x] **AppLayout nav** — Add Decisions nav item

## Results

- **Backend**: `DecisionHistoryService` queries evaluations where `recommendations.selectedTier` exists. Supports paginated listing with filters (date range, team, search text across model name / preset name / evaluation name / provider name). Detail endpoint resolves model names, dataset name, user name, and builds a chronological timeline.
- **API routes**: 2 routes following existing middleware pattern (auth → tenant context → permission → service → response). List supports pagination, date range, team, and text search filters. Detail returns full evaluation with enriched context.
- **Frontend**: 2 Svelte 5 components using `$state`, `$derived`, `$effect`. `DecisionHistory` shows a filterable, paginated chronological log with search, team, and date filters. `DecisionDetailView` shows full decision context: all three recommendation tiers (with selected tier highlighted), decision metadata, evaluation context with model rankings, and event timeline.
- **Navigation**: Added "Decisions" nav item (clock icon) to AppLayout sidebar.
- **RBAC**: Uses existing `evaluation.read` permission (decisions are read-only historical records).
- **Lints**: All 7 new/modified files pass lint checks. `astro check` shows no new errors (7 pre-existing errors in audit.test.ts are unchanged).

---

# Phase 3 — Task 3.12: App Layout, Dashboard, and Navigation

## Plan

- [x] **Sidebar nav** — Added Datasets, Evaluations, Settings nav items to AppLayout.astro (8 total, matching spec order)
- [x] **Sidebar collapse** — Desktop collapse/expand toggle with localStorage persistence, icon-only mode at 64px
- [x] **Top bar** — Search placeholder (⌘K hint) and notification bell icon between logo and user menu
- [x] **Dashboard API** — `GET /api/orgs/[orgId]/dashboard` aggregate endpoint: stats, recentDecisions, gettingStarted
- [x] **DashboardView** — `DashboardView.svelte` Svelte 5 component: stats grid, recent evaluations, quick actions, getting started checklist
- [x] **Dashboard page** — `app/index.astro` renders DashboardView as Svelte island with `client:load`
- [x] **Register redirect** — RegisterForm.svelte now redirects to `/app/onboarding` instead of `/app`

## Results

- **Backend**: New `/api/orgs/[orgId]/dashboard` endpoint aggregates `countDocuments` across evaluations (total, completed, running), presets, memberships, datasets via `Promise.all`. Returns recent completed evaluations with recommendations and a `gettingStarted` checklist. Follows existing middleware pattern (auth → tenant context → business logic → response).
- **Frontend**: `DashboardView.svelte` (Svelte 5 runes) fetches from dashboard API on mount, shows loading skeletons, 4 stat cards (evaluations, presets, datasets, members), recent evaluations list with time-ago display, quick action buttons, and conditional getting-started checklist with progress bar.
- **Layout**: Sidebar now has 8 nav items (Dashboard, Model Registry, Presets, Datasets, Evaluations, Decisions, Members, Settings). Desktop collapse toggle persists to localStorage, hides labels and shrinks to icon-only width. Collapse icon rotates 180° when collapsed. Top bar gains search placeholder and notification bell.
- **Auth fix**: RegisterForm.svelte redirects to `/app/onboarding` per spec (was `/app`).
- **Build**: `astro build` succeeds. `astro check` shows no new errors (7 pre-existing in audit.test.ts unchanged).

---

# Phase 4 — Task 4.1: Evaluation Credits Model and API

## Plan

- [x] **Schema** — Extend billing: `creditBalance` on BillingAccountDocument; `CreditUsageRecordDocument`, `creditUsageRecords` collection; `CreditUsageReason`, `CreditUsageHistoryFilters`, `InsufficientCreditsError`
- [x] **Migration** — Add `creditUsageRecords` to tenant collections and index `{ organizationId: 1, createdAt: -1 }`
- [x] **Repository** — `getBalance()`, `getUsageHistory(filters)`, `deductCredits(amount, reason, options)` (atomic), `addCredits(amount, reason, options)` (atomic)
- [x] **Service** — `getBalance()`, `getUsageHistory(filters)`, `deductCredits(…, ctx?)`, `addCredits(…, ctx?)` with audit logging
- [x] **API** — `GET /api/orgs/:orgId/billing/credits` with optional `includeHistory`, `limit`, `offset`, `from`, `to`
- [x] **Audit** — `billing.credit_add`, `billing.credit_deduct` actions

## Results

- **Backend**: Credit balance stored on billing account; usage history in `creditUsageRecords` (signed amount, reason, optional evaluationId/referenceId). Deduct is atomic (condition + $inc); add appends record. Service throws `InsufficientCreditsError` when deduct would go negative. Existing billing accounts without `creditBalance` are treated as 0 (no data migration required).
- **API**: `GET /api/orgs/:orgId/billing/credits` returns `{ balance }`; with `includeHistory=true` adds `usageHistory` (paginated, filterable by from/to/limit/offset). Permission: `billing.view`.
- **Verification**: Billing account exposes credit balance and usage history via API; credits can be deducted and added atomically; balance and history stay consistent.

---

# Phase 4 — Task 4.3: Payment Provider Integration (Stripe)

## Plan

- [x] **Stripe SDK & config** — Add `stripe` package; `config.stripe` (secretKey, webhookSecret, optional price IDs)
- [x] **Billing repo** — `updateStripeFields()`, `findByStripeCustomerId()`, `findByStripeSubscriptionId()`
- [x] **stripe.ts** — getStripe(), getOrCreateCustomer(), createCheckoutSession(), createPortalSession(), constructWebhookEvent(), handleStripeWebhookEvent()
- [x] **Webhook mapping** — subscription created/updated → update tier + plan allowance credits; subscription deleted → revert to free; invoice.payment_failed → past_due; checkout.session.completed → one-time credits
- [x] **API** — POST `/api/orgs/[orgId]/billing/checkout` (checkout session), POST `/api/orgs/[orgId]/billing/portal` (portal session)
- [x] **API** — POST `/api/webhooks/stripe` (raw body, signature verification, no session auth)
- [x] **Tests** — `billing-stripe.test.ts`: repo Stripe fields, webhook handlers (subscription created/deleted, invoice failed, checkout completed)

## Results

- **Config**: `src/lib/config.ts` — `stripe.secretKey`, `stripe.webhookSecret`, `stripe.priceIdTeam`, `stripe.priceIdPlatform`, `stripe.priceIdCredits100`, `stripe.isConfigured`.
- **Repo**: `BillingRepository.updateStripeFields()`, static `findByStripeCustomerId(db, id)`, `findByStripeSubscriptionId(db, id)`.
- **Stripe module**: `src/lib/modules/billing/stripe.ts` — Stripe client, get/create customer, checkout (subscription or payment mode), portal session, webhook construct + handle. Price-to-plan mapping via env (STRIPE_PRICE_TEAM_MONTHLY, STRIPE_PRICE_PLATFORM_MONTHLY).
- **Routes**: POST `.../billing/checkout` (body: mode, priceId, successUrl, cancelUrl, optional creditsAmount); POST `.../billing/portal` (body: returnUrl); POST `/api/webhooks/stripe` (raw body + Stripe-Signature).
- **Verification**: 11 new tests in `billing-stripe.test.ts` pass; all 38 billing tests pass. No new astro check errors in Task 4.3 files.

---

# Phase 4 — Task 4.4: Upgrade and Downgrade Plan Flows

## Plan

- [x] **Plan selection API** — GET `/api/orgs/[orgId]/billing/plans` returns available plans (from TIER_LIMITS + config), with `current` flag and optional `priceId` for self-serve
- [x] **Stripe helpers** — `getAvailablePlans()`, `isUpgrade(current, new)`, `getPriceIdForPlan(plan)`, `updateSubscriptionToPlan(subId, priceId)`, `cancelSubscriptionAtPeriodEnd(subId)`, `reactivateSubscription(subId)`
- [x] **Checkout** — POST checkout accepts `plan` ("team" | "platform") for subscription mode in addition to `priceId`
- [x] **Upgrade (existing subscription)** — POST `/api/orgs/[orgId]/billing/subscription/change-plan` with `{ plan }` for Team → Platform (Stripe proration)
- [x] **Cancel at period end** — POST `/api/orgs/[orgId]/billing/subscription/cancel`; webhook stores `cancelAtPeriodEnd`; subscription.deleted reverts to free
- [x] **Reactivate** — POST `/api/orgs/[orgId]/billing/subscription/reactivate` clears cancel_at_period_end
- [x] **Schema** — `cancelAtPeriodEnd` on BillingAccountDocument; webhook subscription.updated/deleted sets it
- [x] **Audit** — billing.tier_change for change-plan, cancel, reactivate
- [x] **Tests** — updateStripeFields(cancelAtPeriodEnd), subscription.updated with cancel_at_period_end, getAvailablePlans/isUpgrade/getPriceIdForPlan

## Results

- **APIs**: GET `.../billing/plans` (plans + currentPlan). POST `.../billing/subscription/change-plan` (upgrade only, requires existing subscription). POST `.../billing/subscription/cancel` (cancel at period end). POST `.../billing/subscription/reactivate`. Checkout accepts `plan` for subscription mode.
- **Flow**: Free → paid via checkout (plan or priceId). Lower paid → higher paid via change-plan (Stripe subscription update, proration). Cancel/downgrade via cancel endpoint; access until period end; webhook subscription.deleted sets plan to free.
- **Verification**: Self-serve upgrade from free to paid uses checkout; upgrade from Team to higher tier uses change-plan; cancel keeps access until period end then webhook reverts.

---

# Phase 4 — Task 4.5: Purchase or Top-Up Evaluation Credits

## Plan

- [x] **Credit pack config** — Add `STRIPE_PRICE_CREDITS_500`, `STRIPE_PRICE_CREDITS_2000` (100 already existed); stripe config getters for all three
- [x] **Stripe module** — `CreditPack` interface; `getCreditPacks()` (returns only packs with configured priceId); `getCreditPackById(packId)` for checkout
- [x] **List packs API** — GET `/api/orgs/[orgId]/billing/credit-packs` returns `{ creditPacks, allowed }`; `allowed` true only when Stripe configured and org on team/platform; permission `billing.view`
- [x] **Checkout** — POST checkout accepts `packId` for one_time mode (resolves to priceId + creditsAmount); policy: one-time credit purchase only for paid plans (403 UPGRADE_REQUIRED for free)
- [x] **Tests** — getCreditPacks / getCreditPackById (env-driven, only configured packs returned; getCreditPackById undefined for unknown/unconfigured)

## Results

- **Config**: `stripe.priceIdCredits100`, `priceIdCredits500`, `priceIdCredits2000` from env (STRIPE_PRICE_CREDITS_100, _500, _2000).
- **Stripe**: `getCreditPacks()` returns array of `{ id, credits, priceId, label }` for each configured pack; `getCreditPackById(id)` for checkout resolution.
- **API**: GET `.../billing/credit-packs` returns `creditPacks` (available packs) and `allowed` (true when Stripe configured and plan is team or platform). UI can show packs and disable purchase or show "Upgrade to purchase" when `allowed` is false.
- **Checkout**: For `mode: "one_time"`, body may include `packId` (e.g. "100", "500", "2000") instead of `priceId` + `creditsAmount`; invalid pack returns 400 INVALID_PACK. Paid-plan policy: free/enterprise orgs get 403 UPGRADE_REQUIRED when attempting one-time credit checkout. Webhook (existing) adds credits on checkout.session.completed and records in usage history (reason top_up).
- **Verification**: One-time credit purchase adds to balance and appears in usage history (existing webhook test). Receipt/invoice via Stripe Checkout/customer portal. All 21 billing-stripe tests pass.

---

# Phase 4 — Task 4.6: Drift Tracking Optional Add-On

## Plan

- [x] **Schema** — Add `driftTrackingEnabled`, `driftAddOnSubscriptionItemId`, `driftAddOnCancelAtPeriodEnd` to BillingAccountDocument
- [x] **Config** — `STRIPE_PRICE_DRIFT_ADDON_MONTHLY` (optional) in stripe config
- [x] **Stripe** — `getDriftAddOnPriceId()`, `isDriftAddOnAvailable()`, `addDriftAddOnToSubscription(subId)`, `deleteDriftAddOnSubscriptionItem(itemId)`; webhook subscription.updated/deleted syncs drift state from subscription items
- [x] **Repo** — updateStripeFields accepts drift fields; reconciliation: when driftAddOnCancelAtPeriodEnd && currentPeriodEndsAt &lt; now, delete item in Stripe and clear drift state
- [x] **Service** — `reconcileDriftAddOnAtPeriodEnd()` called from getBillingStatus so period-end removal runs on next billing read
- [x] **API** — POST `.../billing/add-ons/drift/enable` (paid plan + subscription required); POST `.../billing/add-ons/drift/cancel` (sets cancel at period end)
- [x] **Audit** — billing.addon_enable, billing.addon_cancel
- [x] **Tests** — updateStripeFields(drift fields), webhook with/without drift item, subscription.deleted clears drift, getDriftAddOnPriceId/isDriftAddOnAvailable

## Results

- **Backend**: Drift add-on is a second subscription item on the main plan subscription. Enable adds the item via Stripe and sets driftTrackingEnabled + driftAddOnSubscriptionItemId. Cancel sets driftAddOnCancelAtPeriodEnd (no immediate Stripe delete); when period has ended, getBillingStatus triggers reconciliation which deletes the item (proration_behavior: none) and clears drift state. Webhook subscription.updated syncs drift state from subscription items; subscription.deleted clears drift fields.
- **APIs**: POST `.../billing/add-ons/drift/enable` (403 UPGRADE_REQUIRED for free, 400 NO_SUBSCRIPTION/ALREADY_ENABLED when applicable). POST `.../billing/add-ons/drift/cancel` (400 NOT_ENABLED/INVALID_STATE when applicable). GET `.../billing` returns billing account including driftTrackingEnabled, driftAddOnCancelAtPeriodEnd for UI (Task 4.7).
- **Verification**: Enabling drift add-on activates feature flag; cancelling schedules removal at period end; reconciliation disables at period end with no refund. All 55 billing tests pass (28 in billing-stripe.test.ts).

---

# Phase 4 — Task 4.7: Billing UI (Subscription, Payment, Invoices, Cancel)

## Plan

- [x] **Settings structure** — Add Settings sub-nav (Organization | Billing); create `/app/settings/billing` page
- [x] **BillingView component** — Svelte 5 component: fetch billing status, plans, credit-packs; display current plan, next billing date, credit summary
- [x] **Subscription section** — Current plan, next billing date; "Upgrade" / "Change plan" (checkout or plan selector); "Cancel subscription" / "Re-subscribe" with confirm modal when cancelAtPeriodEnd
- [x] **Payment & invoices** — "Update payment method" and "View invoices" open Stripe Customer Portal (POST portal with returnUrl)
- [x] **Cancel/downgrade** — "Cancel subscription" with confirm; show "Active until &lt;date&gt;" and "Re-subscribe" when cancelling
- [x] **Add-ons** — Drift tracking status; Enable / Cancel (POST add-ons/drift/enable, add-ons/drift/cancel)
- [x] **Credits** — Credit balance summary; link "Purchase credits" (checkout with packId or credit-packs modal)
- [x] **Persistence** — subscription/cancel and subscription/reactivate persist cancelAtPeriodEnd in DB for immediate UI

## Results

- **Settings**: Sub-nav (Organization | Billing) added to `settings.astro` and new `settings/billing.astro`; both use same AppLayout and nav.
- **BillingView**: `src/components/billing/BillingView.svelte` (Svelte 5 runes). Fetches GET billing, GET plans, GET credit-packs; shows Plan & credits, Payment & invoices (portal), Subscription (cancel/re-subscribe), Add-ons (Drift enable/cancel), Purchase credits (pack buttons). Confirm modal for cancel subscription; Stripe configured inferred from plans with priceId.
- **APIs**: `subscription/cancel.ts` and `subscription/reactivate.ts` now persist `cancelAtPeriodEnd` via `repo.updateStripeFields()` for immediate UI consistency.
- **Verification**: Build passes. Billing tests require MongoDB (MongoMemoryServer); manual verification: Org Admin can open Settings → Billing, see plan/credits, open portal for payment/invoices, cancel with confirm and re-subscribe, manage drift add-on, purchase credits when on paid plan.

---

# Phase 4 — Task 4.8: Credit Display and Evaluation Run UX

## Plan

- [x] **Header credit display** — Create `CreditBalance.svelte` (Svelte 5): fetch GET `.../billing/credits` when orgId present; show "X credits" with link to Billing; hide on 403/error
- [x] **AppLayout** — Add CreditBalance in header (pass orgId), client:load
- [x] **Dashboard** — Show credit balance in DashboardView (fetch credits; link to Billing)
- [x] **EvaluationSetup step 4** — Show estimated credits (models × samples), fetch balance; show "Your balance: Y"; if insufficient, block Run and show CTAs (Top up / Upgrade)
- [x] **EvaluationSetup submit** — On 402 INSUFFICIENT_CREDITS, show error message with balance/required and CTAs to top-up or upgrade

## Results

- **CreditBalance.svelte**: Svelte 5 component in `src/components/app/`. Accepts `orgId`, `compact`, `showLink`. Fetches GET `.../billing/credits`; shows "X credits" (compact pill for header) or "X credits remaining · Billing →" (dashboard). Renders nothing on 403/error so users without `billing.view` don't see the widget.
- **AppLayout**: CreditBalance added in header between search and notification bell when `orgId` is present.
- **DashboardView**: Credit balance line under welcome message via CreditBalance with `compact={false}`.
- **EvaluationSetup**: Step 4 (Review) shows "Estimated credits" (models × samples, matches backend) and "Your balance" (fetched when step is 4). If balance < estimatedCredits, amber alert with "Top up credits" and "Upgrade plan" links to `/app/settings/billing`, and Run button disabled with label "Insufficient credits". On POST run returning 402 with `code: INSUFFICIENT_CREDITS`, same alert and CTAs shown; button stays disabled.

## Verification

- User sees current credit balance in header (when org context and billing.view) and on dashboard
- Evaluation run flow shows estimate and balance on review step; prevents run when insufficient credits with clear next steps; 402 response shows same CTAs
- `npm run build` completes successfully

---

# Module Implementation Context Documentation

## Plan

- [x] Create `implementation-status.md` for foundation modules: auth, rbac, audit, admin
- [x] Create `implementation-status.md` for tenant lifecycle modules: organization, membership, teams, project
- [x] Create `implementation-status.md` for core domain modules: model-registry, presets, analysis, recommendation-engine
- [x] Create `implementation-status.md` for complex modules: evaluations, golden-datasets, billing, invites
- [x] Create `implementation-status.md` for system-config
- [x] Create `unimplemented-modules.md` summary for compliance, drift, notification, report, webhook
- [x] Verify all 19 files exist with correct structure and accurate gap analysis

## Results

Created 18 `implementation-status.md` files alongside existing `module-context.md` design specs in `docs/03-modules/`, plus 1 summary file for unimplemented modules (19 files total).

Each file documents: implemented capabilities, actual API endpoints, code structure with line counts, supported workflows, gaps between design and implementation, integration points, and enhancement context.

### Files Created

| Module | Status | Key Gaps |
| --- | --- | --- |
| auth | Partially Implemented | Email verification not configured, auth-state unused, invite pre-fill missing |
| rbac | Partially Implemented | No caching, no team-scoped checks, no custom roles |
| audit | Partially Implemented | No read API, no retention/TTL, manual logging (no auto-middleware) |
| admin | Partially Implemented | No suspend/activate routes, no user impersonation, no user list |
| organization | Partially Implemented | No list-my-orgs, no deactivate, no status enforcement |
| membership | Implemented | Invite acceptance bypasses MembershipService |
| team | Implemented | Archived projects block delete, no default preset/project |
| project | Implemented | Archived projects not read-only, no org status check |
| model-registry | Partially Implemented | No provider CRUD, no registry refresher, no drift notification |
| preset | Partially Implemented | No share endpoint, no project filter, no org compliance integration |
| analysis | Partially Implemented | No design spec exists; missing recommendations, export, audit |
| recommendation-engine | Partially Implemented | No evaluation-based recommendations, no scoring.ts |
| evaluation | Partially Implemented | Synchronous execution (no job queue), no recommendation generation, mock results |
| golden-dataset | Implemented (deviations) | Samples in MongoDB not S3, no download endpoint |
| billing | Partially Implemented | No invoices API, no monthly reset cron, limit enforcement not wired |
| invite | Partially Implemented | No email sending, no resend, no auto-accept after registration |
| api-key | Partially Implemented | No admin system keys, no permission subset validation |
| system-config | Partially Implemented | No DELETE route, no public flags endpoint, no caching |
| **unimplemented-modules.md** | Summary | compliance, drift, notification, report, webhook |

---

# Onboarding: Invitation emails from templates

## Plan

1. **Config** — Add `USE_REAL_EMAIL_SERVICE` (boolean). When `false`: invitation emails are not sent; rendered HTML is printed to console. When `true`: send via real provider (Resend REST API when `RESEND_API_KEY` is set; otherwise log warning and skip).
2. **Template loading** — Load `src/templates/onboarding/invite-to-join.html` from disk (path relative to module via `import.meta.url` + `readFileSync`).
3. **Invitation email sender** — New module (e.g. `src/lib/shared/email/invitation-email.ts`): build invite URL from auth base URL, load template, fill placeholders with `fillPlaceholders` from templates/onboarding, optionally fetch inviter name from DB. If `USE_REAL_EMAIL_SERVICE` is false: `console.log` subject + summary or HTML. If true and `RESEND_API_KEY` set: POST to Resend API; if true and no key: log warning and skip.
4. **Wire invite flow** — After successful `createInvite` in `POST /api/orgs/[orgId]/invites`, call the invitation email sender with invite document, org name, base URL, and inviter ID (to resolve name). Do not await in a way that blocks the response; fire-and-forget or `waitUntil`-style so API returns 201 immediately and email is sent asynchronously where possible.
5. **Verification** — Build passes; with `USE_REAL_EMAIL_SERVICE=false`, sending an invite logs the email to console; with `true` and key, email is sent (or warning logged if no key).

### Tasks

- [x] **O1** Add `USE_REAL_EMAIL_SERVICE` and optional `RESEND_API_KEY` to `src/lib/config.ts`.
- [x] **O2** Add embedded template `invite-to-join.embed.ts` and invitation email sender in `src/lib/shared/email/invitation-email.ts` (render + console vs Resend).
- [x] **O3** In `POST /api/orgs/[orgId]/invites`, after `createInvite` success: get org name, inviter name, build invite URL; call sender (fire-and-forget). Do not fail the request if email send fails or is skipped.
- [x] **O4** Verification: build; test with USE_REAL_EMAIL_SERVICE=false (console output); optionally test with true + RESEND_API_KEY.

## Results

- **Config:** `config.email.useRealEmailService` (env `USE_REAL_EMAIL_SERVICE` = "true"|"1") and `config.email.resendApiKey` (env `RESEND_API_KEY`).
- **Template:** Invite email uses `src/templates/onboarding/invite-to-join.html` via embedded copy in `invite-to-join.embed.ts`; rendered with `fillPlaceholders` from onboarding/render.
- **Sender:** `src/lib/shared/email/invitation-email.ts` — when `useRealEmailService` is false, logs subject/to/org/role/url and HTML preview to console; when true and `resendApiKey` set, POSTs to Resend API; when true and no key, logs warning and skips.
- **API:** After successful `createInvite`, POST handler fetches org name and inviter name, builds invite URL from `authPublicBaseURL`, calls `sendInvitationEmail` fire-and-forget; 201 response unchanged on send failure.
- **Build:** `npm run build` completes successfully.

---

## Sample dataset catalog + import (DONE)

- **Catalog:** [`src/lib/modules/golden-datasets/sample-catalog/`](./../src/lib/modules/golden-datasets/sample-catalog/) — one `samples/<SCENARIO_ID>.json` per row in `EVALUATION_SCENARIO_SEEDS` (17 scenarios), lazy-loaded via `import.meta.glob`.
- **API:** `GET /api/sample-datasets`, `GET /api/sample-datasets/[sampleId]` (preview), `POST /api/orgs/[orgId]/datasets/from-sample` (`dataset.create`). Datasets store `isSample` + `sampleId`; audit action `dataset.create.from_sample`.
- **Limits:** Free plan — one sample import beyond dataset count 0 (`TIER_SAMPLE_DATASET_CARVEOUT`); paid tiers count samples toward normal caps. Org-wide dedupe on `sampleId` (`SampleAlreadyImportedError`). Free zero storage: sample imports allowed up to ~2MB effective cap in `checkStorageLimit`.
- **UI:** [`SampleDatasetGallery.svelte`](../src/components/datasets/SampleDatasetGallery.svelte) — category filter, preview, import; [`DatasetManager.svelte`](../src/components/datasets/DatasetManager.svelte) “Browse samples” + empty-state CTA + Sample badge; [`EvaluationWizard.svelte`](../src/components/evaluations/EvaluationWizard.svelte) step 2 empty state + `importTeamId`; [`evaluations/new.astro`](../src/pages/app/evaluations/new.astro) passes `canCreateDataset`.
- **Tests:** [`golden-dataset-import-sample.test.ts`](../src/test/modules/golden-datasets/golden-dataset-import-sample.test.ts); audit schema test regex updated for multi-segment action keys.
- **Verification:** `pnpm test:run` (302 tests), `pnpm build`.
