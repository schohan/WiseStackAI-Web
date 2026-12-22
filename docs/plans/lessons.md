# Lessons Learned

## 2026-12-17: Reuse the shared styles before adding a look

**Mistake:** pages styled the same pieces by hand: 8 page-title styles, 7 hand-built tab lists, 38 toggles in two looks, 12+ versions of error boxes, and status colours split between emerald/green, red/rose and sky/blue. Pages looked different for no reason.

**Rule:** before any UI work, read `components.css`, `theme.css` and `src/components/ui/`, and use the comparison page as the reference. If a needed look is missing, add it once as a shared class or `ui/` component and use that. Never a one-page variant.

## 2026-12-17: Every app page uses the layout's page frame

**Mistake:** project pages turned off `<main>`'s padding (`projectShell`) and drew their own grey, centred `max-w-6xl` canvas. Going from "New project" (standard frame) to the new project's page moved the title 80px and changed the background.

**Rule:** `AppLayout`'s `<main>` (`app-page-padding`, full width, page background) is the only page frame. A page or shell component never adds its own outer padding, max-width centring or background. When a change touches page width or padding, measure the title's x/y on a few unrelated pages and on the page being changed: they must match.


## 2026-12-14: Label role-specific sidebar sections

When reviewing shared navigation, check the sidebar with each available role. Give role-specific groups the same visible heading, accessible group name, and collapsed-rail divider as their sibling sections.

## 2026-12-09: A disabled Save button must say why, and every rule behind it must be visible

**Bug:** In the benchmark wizard's "Build dataset from prompt" panel, every starred field was filled in but Save Dataset stayed disabled.

**Root cause:** `canSubmitImport` also needed a non-empty expected value on every case when the panel opened from a prompt. That field was not starred, the starter case opened with it empty, and nothing on screen named the rule. The rule also applied to checklist-graded task types, where an expected answer is optional.

**Pattern to watch for:** Each condition in a `canSubmit`/`disabled` expression needs a visible marker on its field (a star, or "(optional)") and a sentence next to the button when it blocks. Build the reason as a pure function that returns a message or null (see `authoredDatasetBlocker`), and derive the disabled state from it. Do not keep a boolean and a message as two separate checks that can drift apart.

**Fix:** `lib/datasets/case-authoring.ts` holds the rules, and both the prompt panel and the upload panel show the blocker text. Expected answers are required only when the task type does not use criteria.

## 2026-11-06: Link-styled buttons need the shared link class

**Bug:** The Logs message column opened the detail row, but the cursor stayed an arrow.

**Root cause:** The control was a `<button>`. Browsers keep the arrow on buttons. Anchors get the hand. A one-off `cursor-pointer` on each page drifts.

**Pattern to watch for:** Text that navigates or opens a detail uses `.link`. That class sets the hand cursor, brand color, and hover underline. Do not add `cursor-pointer` to a new text link.

**Fix:** `.link` lives in `components.css`. `base.css` also gives the hand cursor to anchors and to buttons that already use a hover underline.

## 2026-11-05: A selected canary must not lose to a stale force-off, and Home must not die when a sibling feature is off

**Bug:** Organization 2 was added to the Model Matcher selected list, but the workspace sidebar still showed only Home and Prompts. Workspace Home showed “Evaluations are not enabled for this organization”.

**Root cause:** An older org-scope `enableModelMatcher: false` still won over the newer global selected list, so access returned enabled false and the tab stayed hidden. Evaluations stayed off (no global row). Workspace Home loaded evaluations in the same `Promise.all` as the rest of the page, and `listWorkspaceEvaluations` threw the 403 message, so the whole page became that error.

**Pattern to watch for:** Saving Selected tenants is an explicit allow. Clear a stored force-off for those tenants at save time, and repair any row already blocking a saved list. A disabled feature must return empty data on a shared page. Do not let one feature’s 403 replace Home, and hide that feature’s buttons and links.

**Fix:** `updateFeatureRelease` deletes org-scope `false` overrides for tenants on a selected list. Workspace Home loads evaluations access first and skips the list when the feature is off. A 403 `FEATURE_DISABLED` from the evaluations list returns an empty array.

## 2026-11-05: Canary flags must match the tenant, including for a superadmin

**Bug:** A superadmin (including an assumed-org session) still saw Model Matcher when `enableModelMatcher` was off for that tenant.

**Root cause:** `modelMatcherOpenForViewer` and tenant HTTP treated `isSuperadmin` as enough to open the feature. That hid the canary: the person checking the tenant did not see what the tenant sees.

**Pattern to watch for:** Do not bypass a release flag for superadmin on tenant pages or `/api/orgs/...` routes. Platform jobs that must keep running (ops reconcile) opt in on the service. A new product feature is a `release` catalog entry and stays off until `/app/admin/features` sets Selected or All.

**Fix:** Tenant Model Matcher follows the flag only. Evaluations and drift monitoring use the same release resolution.

## 2026-10-15: OpenRouter model refresh ignores a bad stored API key

**Bug:** Replacing the OpenRouter provider source key with a bad value still completed a model refresh (465 models, 0 errors).

**Root cause:** `GET /api/v1/models` and the per-model endpoints catalog are public. OpenRouter returns HTTP 200 for a missing or rejected bearer token. Refresh only checked that some key string was stored, then treated that 200 as success. `GET /api/v1/key` is the call that rejects the key (401). The refresh also ignored `modelsUrl` / `apiBaseUrl` on the provider source and always used `OPENROUTER_MODELS_URL`.

**Pattern to watch for:** Do not treat a successful OpenRouter catalog fetch as proof the stored key works. Verify `GET {source}/key` with the key decrypted from that provider source, and send catalog requests to the URL stored on the source.

**Fix:** OpenRouter refresh now fails when `/key` rejects the stored key, before any models are ingested. Catalog requests use the source `modelsUrl` or `apiBaseUrl`. Artificial Analysis refresh fails the job when the stored key is rejected, and uses the source `modelsUrl`. The job error says authentication failed (401) due to a bad API key. It does not repeat provider text such as "Missing Authentication header", which describes the same rejected key.

## 2026-10-15: Default org has no billing account and no way to create one

**Bug:** Superadmin on the Default organization saw "Billing account not found for organization …" on Billing, with only Retry. Admin plan edits failed the same way.

**Root cause:** Seed 006 creates the Default org without a `billingAccounts` row. `OrganizationService.createOrganization` does create one. Billing reads and plan changes throw `BillingAccountNotFoundError` and the UI never offered to create the missing account.

**Pattern to watch for:** Any org created outside `OrganizationService.createOrganization` (seeds, manual inserts) must also get a billing account. Do not only show the 404. People who can manage billing need a create action, and a backfill seed must cover orgs that already exist.

**Fix:** Settings → Billing and the admin tenant page can create the account from the current plan. Seed 022 backfills orgs that are missing one. Seed 006 now creates the account for new Default orgs.

## 2026-09-22: Trials tab follows system-config plan ids, not the billing screen

**Bug:** A Starter org with credits still had no workspace Model Matcher tab.

**Root cause:** `SystemConfigService.getFeatureFlagsForOrg` resolved `enableModelMatcher` from `system-config.schema` defaults keyed `free | team | platform | enterprise`. Billing and `organizations.plan` use `free | starter | growth | business | enterprise`. `starter` spread an undefined default and had no `systemConfig` tier row, so the flag stayed false. `organizations.featureFlags` is not read by this path. There is no Settings screen that writes the flag.

**Pattern to watch for:** Do not tell a user to flip `enableModelMatcher` in Settings or by adding an org-level systemConfig row. When a feature is tier-gated, the lookup must use `normalizeOrganizationPlan` and the current plan ids from `organization.schema.ts`.

**Fix:** Feature-flag defaults now come from the organization plan map. Starter and Growth enable model matchers unless a tier row says otherwise.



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

## 2026-10-15: Superadmin still sees Model Matcher when the org plan keeps the flag off

**Bug:** On the Default organization (plan `free`), the workspace nav hid Model Matcher from the superadmin.

**Root cause:** `enableModelMatcher` is false for the free tier, including the systemConfig row `scope: tier, scopeId: free`. The workspace tab, the page redirect, and `ModelMatcherService.assertEnabled()` all required that flag. Superadmin permission bypass does not turn feature flags on.

**Pattern to watch for:** Do not enable the flag on the Default org or the free tier to unblock a superadmin. Other members of a free org should still not see Model Matcher. Bypass the flag only for `isSuperadmin`, in the access response, the page gate, and the service.

**Fix:** Superseded on 2026-11-05. Tenant pages follow the release flag, including for a superadmin. See the canary lesson above. Platform jobs still opt in with `viewerIsSuperadmin`.

## 2026-11-29: Phrase renames must match whole words

**Bug:** After the Model Matcher → Quick Compare wording pass, an error read "Failed to load Quick Compareing models".

**Root cause:** The rename script replaced the phrase "load match" with plain substring replacement, so it also rewrote "load matching". A second pass that turned prose "evaluation" into identifiers also crossed string boundaries and broke two lines of code.

**Pattern to watch for:** Phrase rules in bulk renames need word boundaries on both ends (`\bload match\b`). Never apply a regex that spans from one string literal into the next. After any bulk rename, grep for suffix artifacts (`Compareing`, `Benchmarkd`) and run the type check before moving on.

**Fix:** Restored the original message. Type check and tests run after every rename slice.

## 2026-11-30: Quick Compare must use the same image capability for picking and running

**Bug:** Grok 4.20 and Grok 4.20 Multi-Agent showed “Reads images” in Quick Compare, then attachment validation rejected them.

**Root cause:** The registry picker included the inference offering's stored `Vision` tag. The run validator only considered structured modalities, which were missing on those records.

**Pattern to watch for:** Derive image support from the exact inference offering used for the run. Use its input modalities when available and fall back to its stored capability tags. Keep family-level enrichment available for discovery and use the offering-level decision for both the attachment picker and submission validation.

## 2026-12-01: Check a collection's unique indexes before storing a new kind of document in it

**Bug:** After Phase 7 stored decisions made without a benchmark as `kind: "decision"` benchmarks, creating any new benchmark draft in that organisation failed with a 500 (E11000).

**Root cause:** Migration 032 made `{ organizationId, definitionId, idempotencyKey }` unique and `sparse`. Sparse does nothing on a compound index that includes a field every document has, so every benchmark without a definitionId and an idempotencyKey collided with the others. Unit tests used fresh databases with one such document, so nothing caught it until a second one existed.

**Pattern to watch for:** When a new kind of document joins an existing collection, list that collection's unique indexes and check the new document against each one. For "unique only when present", use `partialFilterExpression`, never `sparse`, on compound indexes. Test uniqueness with two documents, not one.

**Fix:** Migration 036 replaces the index with a partial one on `idempotencyKey`, with a test that shows the collision before and its absence after.

## 2026-12-01: A Svelte prop in the interface isn't a prop until it's destructured

**Bug:** The decision detail view stopped opening. The console showed `ReferenceError: canExportBrief is not defined` in DecisionHistory.svelte.

**Root cause:** I added `canExportBrief?: boolean` to the component's `Props` interface and passed it on in the markup, but left it out of the `let { … }: Props = $props()` destructuring. `astro check` reported 0 errors, because the template reference wasn't flagged. The page only failed once the branch that used it rendered.

**Pattern to watch for:** When threading a new prop through components, check each one's `$props()` destructuring as well as its interface (grep the prop name and expect it in both places). Then click through the view that renders it in the browser, and read the console, before calling the UI done.


## 2026-12-02: When merging two flows, merge their vocabularies too

**Correction:** After I unified the two benchmark wizards, the user found no embeddings, audio or video scenarios, even though the workspace flow had always covered them.

**Root cause:** The old collection wizard had a 17-entry scenario catalog. The workspace flow described the same idea with its model-step task categories: Search & RAG › Embeddings, Image & Video, Speech & Audio. I carried the catalog over and kept the categories only as a model filter. So the merged flow offered fewer choices than the workspace flow did on its own.

**Pattern to watch for:** When two flows are merged, list every set of choices each one offers (scenarios, task categories, templates) and check that the merged flow covers the union, with a test that fails on any gap. Don't drop choices just because the backend can't fully run them yet. Keep them, label them honestly (here "Shortlist only"), and report the gap.

**Fix:**
- Every scenario links to a model-step category and task.
- A test fails if any category has no scenario.
- 15 scenarios were added.
- The catalog re-syncs on every `pnpm db:seed`.

## 2026-12-09: Keep new configuration to the minimum the user needs

**Correction:** I proposed six `EXEC_LLM_OVERRIDE_*` variables for the local LLM test setting (model, model map, embed model, key and others). The user asked for just two: the URL and the timeout.

**Pattern to watch for:** Before adding a setting, check whether the value can be derived. Here the model can be read from the server's `GET /models`, and an alias proxy can do per-model mapping. Add a knob only when there is no sensible default and no way to discover the value. Put a variation point behind one adapter, here the `LlmRouter` in `app/providers/llm_routing.py`, rather than in more flags spread across the call sites.

## 2026-12-11: Check the deployment stage before planning a migration

**Correction:** My first plan to fold the Python execution plane into TypeScript included steps to reduce porting risk: comparing outputs from both versions, draining jobs before switching over, and migrating secrets. The user pointed out that the app isn't deployed in production yet, so none of that applies.

**Pattern to watch for:** Before planning a migration or rewrite, check whether there is production data, live deployments or external API clients (look at `deploy/` for "not yet deployed" and ask if unclear). If there are none, plan a single cutover on one branch: change data shapes freely, drop legacy fallbacks, and let ported tests prove correctness. Keep compatibility steps only for things that actually exist.

## 2026-12-16: Check every tool that reads a setting before changing it

**Correction:** I moved the laptop `dev` stack to `DB_MODE=host`. That quietly changed which settings `pnpm initdb dev` read: `scripts/initdb` preferred the stack's folder unless its database was in a container. `pnpm initdb dev` then seeded `wisestack_dev` (the stack's database and login) while `pnpm dev` used `.env`'s database. The user couldn't sign in. Separately, a test of mine that read `DATABASE_URL` too late fell back to the default `mongodb://localhost:27017/wisestackai` and wrote three users into the user's real MongoDB.

**Pattern to watch for:** Before changing a setting such as `DB_MODE`, find every command that branches on it (`grep` the scripts too, not only `src/`) and run the user's documented flow (SETUP.md) end to end after the change. Each tool should read the settings of what it starts: `pnpm initdb` uses `pnpm dev`'s `.env`, `deploy/ops` the stack's folder. Tests must never be able to reach a developer's database: `src/test/setup.ts` points `DATABASE_URL` at the in-memory replica set, and after a test run, compare the real `mongod`'s document counts.

## 2026-12-21: Switching tabs must not change anything outside the tab panel

**Correction:** Moving between Benchmarks and Datasets made the whole page jump. Datasets left out the project title block (`chrome="overview"`), and other tabs put their own buttons in the title or tab row.

**Pattern to watch for:** Every page behind a tab renders the same frame: same title, description and tab row, filled in by the server. A page's own buttons, notices and loading states go inside `ProjectTabPanel`. After changing a tab page, compare the position of the tab row and the panel on every sibling tab.
