# Phase 3 MVP features discussion
_Exported on 2/23/2026 at 23:46:06 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (966-1070) 

---

**Cursor**

This is a substantial task with 9 components to build. Per workspace rules, I'll gather context first, then switch to plan mode to design the approach before implementing.

Let me start by reading the context files referenced in the task.

Good - the exploration shows that many of these files already exist. Let me read the actual implementations to understand what's there and what gaps remain.

After thorough exploration, I can see that **most of Task 3.12 is already implemented**. Here's the gap analysis:

**Already complete:**
- `AppLayout.astro` — full layout with sidebar, top navbar, mobile responsive, auth checks
- `login.astro` / `register.astro` — clean pages with redirect-if-authenticated logic
- `LoginForm.svelte` / `RegisterForm.svelte` — Svelte 5 with email/password, social OAuth, validation
- `app/index.astro` — basic dashboard with auth check and user context

**Gaps vs. the spec:**

| Item | Status | Gap |
|------|--------|-----|
| Sidebar nav items | Partial | Missing: Datasets, Evaluations, Settings |
| AppSidebar.svelte | N/A | Currently inline HTML in AppLayout (functional, but not a Svelte island) |
| AppTopBar.svelte | N/A | Same — inline HTML (no search or notification bell) |
| DashboardView.svelte | Missing | Dashboard is a basic placeholder, needs: quick stats, recent activity, quick actions, getting started checklist |
| Collapse/expand sidebar | Missing | Mobile toggle works, but no persistent collapse for narrow screens |
| RegisterForm redirect | Minor | Redirects to `/app` instead of `/app/onboarding` per spec |

The biggest gap is the **DashboardView** component. The rest is already working well.

Let me check what API endpoints already exist so I can plan the dashboard data fetching properly.

Good, there's a rich set of API endpoints already. Let me check the key ones for dashboard data and the coding standards.

I now have all the context needed. Let me create the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Let me start by reading the files I need to modify, then work through each todo. The first three all touch `AppLayout.astro`, so I'll tackle them together.

Now let me look at an existing API endpoint to see the exact patterns used, so the dashboard endpoint follows the same conventions.

Good, I have all the patterns I need. Let me now implement all the changes. I'll start with the three AppLayout.astro changes (sidebar nav, collapse toggle, topbar), then move to the new files.

**Step 1: Update AppLayout.astro** — Add nav items, sidebar collapse, and topbar enhancements all at once.

Now add the topbar enhancements (search placeholder and notification bell) between the logo and user menu area.

Now add the sidebar collapse toggle. I need to update the sidebar markup and the script section.

Now update the script block to add collapse functionality with localStorage persistence.

The sidebar needs `lg:w-56` added to the initial class list so the collapse toggle can swap between `lg:w-56` and `lg:w-16`.

Now let me create the dashboard API endpoint. First, let me check how existing endpoints structure their query patterns by looking at one more.

Now let me build the DashboardView component.

Now update the dashboard page to use DashboardView.

Now fix the RegisterForm redirect.

Now let me verify everything. First, check for linter errors across all modified files, then do a build check.

Good, no linter errors. Let me verify the final state of all modified files to make sure everything is consistent.

I notice some inconsistent indentation in the topbar section. Let me fix that.

Now let me run the build to check for compilation errors.

Let me check if these errors are pre-existing or introduced by my changes.

All 7 errors are pre-existing in `src/test/modules/audit/audit.test.ts` — none are from my changes. Let me also do a quick build check to make sure the Svelte component compiles correctly.

Build succeeds cleanly. Let me do one final review to verify correctness of all files.

I notice the `ObjectId` import is unused in the dashboard endpoint. Let me clean that up.

Now let me update the todo file and tasks/todo.md per workspace rules.

All todos complete. Here's a summary of what was built:

## Changes Summary

### Modified Files

1. **`src/layouts/AppLayout.astro`** — Three enhancements:
   - **Sidebar nav**: Added Datasets, Evaluations, and Settings items (now 8 total, matching spec order)
   - **Sidebar collapse**: Desktop collapse/expand toggle at sidebar bottom with `localStorage` persistence. When collapsed, sidebar shrinks to icon-only width (64px) and labels are hidden. Icon rotates to indicate state.
   - **Top bar**: Added a search placeholder button (with `⌘K` hint) and notification bell icon between the logo and user menu

2. **`src/pages/app/index.astro`** — Replaced the static placeholder with `DashboardView` Svelte island (`client:load`), passing `orgId` and `userName` as props

3. **`src/marketing/components/RegisterForm.svelte`** — Fixed post-registration redirect from `/app` to `/app/onboarding` per spec

### New Files

4. **`src/pages/api/orgs/[orgId]/dashboard/index.ts`** — BFF aggregate endpoint that runs 7 parallel MongoDB queries (`countDocuments` + recent evaluations find) and returns stats, recent decisions, and getting-started checklist in a single response

5. **`src/components/app/DashboardView.svelte`** — Svelte 5 component with:
   - Welcome header with user name
   - 4 stat cards (evaluations, presets, datasets, members) with loading skeletons
   - Recent evaluations list with time-ago display and tier badges
   - Quick action buttons (New Preset, Upload Dataset, Run Evaluation)
   - Getting started checklist with progress bar (conditional for users who haven't completed all 3 steps)

### Verification

- `astro build` succeeds cleanly
- `astro check` shows no new errors (7 pre-existing in `audit.test.ts` unchanged)
- Zero linter errors in all modified/new files

