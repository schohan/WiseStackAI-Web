# Phase 3 MVP features discussion
_Exported on 2/22/2026 at 15:36:26 EST from Cursor (2.4.27)_

---

**User**

@phase-3-mvp-features.md (1-31) @phase-3-mvp-features.md (108-219) 

---

**Cursor**

This is Task 3.2 — Model Registry API + UI. It's a substantial task with backend (repository, service, 7 API routes) and frontend (4 Svelte components + page). Per workspace rules, let me switch to plan mode first to design the approach before implementing.

Let me gather the necessary context from the codebase before creating the plan. I'll explore multiple areas in parallel.

I now have a thorough understanding of the codebase patterns. Let me create the plan.

---

**User**

Implement the plan as specified, it is attached for your reference. Do NOT edit the plan file itself.

To-do's from the plan have already been created. Do not create them again. Mark them as in_progress as you work, starting with the first one. Don't stop until you have completed all the to-dos.

---

**Cursor**

Let me start implementing. First, I'll read the existing files I need to build upon.

Now let me read the existing patterns for API routes, audit logging, and an existing service/repository to match exactly.

Let me read the audit schema and an existing service to understand audit logging patterns.

Now let me read the Layout.astro and check for any existing Svelte marketing components to understand the exact Svelte 5 patterns used.

Now I have complete context. Let me start implementing. First, I need to add model registry audit actions to the audit schema, then build the schema additions.

Now creating the repository.

Now creating the service.

Now creating the 4 browse API routes in parallel.

Now creating the admin API routes.

Backend is done. Now moving to the frontend. Let me create all the components and the page.

Now creating the Svelte components. I'll create FilterSidebar, ModelCard, and ModelDetail in parallel, then the orchestrator RegistryBrowser last.

Now creating the main orchestrator component — `RegistryBrowser.svelte`.

Now let me run linter checks on all the files I've created/modified.

One accessibility warning to fix in FilterSidebar. Let me look at the specific line and fix it.

All clean. Now let me do a build check to make sure TypeScript compilation passes.

The 7 errors are all pre-existing in test files (audit and auth tests) - none from the new model registry code. Let me verify by checking specifically for my files in the output.

One minor warning — unused `db` property in the service constructor. Let me fix that.

Now let me update `tasks/todo.md` per workspace rules, and also verify the full file listing of what we created.

All clean. Let me update the tasks file and verify the complete set of files created.

Now let me update the tasks file per workspace rules.

All todos are complete. Here's a summary of everything implemented:

## Task 3.2 — Model Registry API + UI: Complete

### Backend (13 files created/modified)

**Schema additions** — `model-registry.schema.ts`: Added `ModelWithProvider`, `ModelFilters`, `PaginatedModels`, `CreateModelInput`, `UpdateModelInput` interfaces + `ModelNotFoundError`, `ProviderNotFoundError` error classes.

**Repository** — `model-registry.repository.ts`: Global (no `orgId`) with `findModels` supporting 10+ filter dimensions (provider, capabilities, price, context window, benchmarks, compliance, status, search) with pagination + sorting. Superadmin CRUD: `createModel`, `updateModel`, `deprecateModel`.

**Service** — `model-registry.service.ts`: `browseModels` (resolves provider slugs, joins provider details), `getModelDetail`, `compareModels`, `listProviders`, plus admin methods with full audit logging via `createAuditEntry`.

**API Routes** (7 total):
- `GET /api/models` — Browse/filter/search (auth only)
- `GET /api/models/[modelId]` — Model detail (auth only)
- `GET /api/models/compare` — Compare 2-10 models (auth only)
- `GET /api/providers` — List providers (auth only)
- `POST /api/admin/models` — Create model (superadmin)
- `PUT /api/admin/models/[modelId]` — Update model (superadmin)
- `DELETE /api/admin/models/[modelId]` — Deprecate model (superadmin)

**Audit schema** — Added `model.create`, `model.update`, `model.deprecate` actions.

### Frontend (5 files created)

- `registry.astro` — Protected page with auth check, renders Svelte island
- `RegistryBrowser.svelte` — Main orchestrator with search, sort, grid/list view, pagination, debounced fetching
- `FilterSidebar.svelte` — Provider, capability, price, context window, compliance, benchmark filters with responsive mobile slide-over
- `ModelCard.svelte` — Model summary card with provider, pricing, benchmarks, capability/compliance badges
- `ModelDetail.svelte` — Full profile slide-over panel with benchmarks (progress bars), pricing, compliance grid, deployment options, provider details

### Verification

- Zero lint errors
- `astro check` passes with no new errors or warnings
- All Svelte components use Svelte 5 runes (`$state`, `$derived`, `$effect`, `$props`, `$bindable`)
- Follows existing codebase patterns for repositories, services, API routes, and middleware

---

**User**

update Dashboard page to create a two column layout where left column contains pages of interest for user.
Add 'Model Registry' link to left sidebar on updated Dashboard page.

Use prescribed design and coding standard. Reuse components where you can. 

Use base layout to manage top level navbar on all subsequent layouts. 

---

**Cursor**

Let me first understand the current layout structure and coding standards before implementing.

Let me check the existing MarketingLayout and coding standards to understand the full layout hierarchy.

Now I have a clear picture. The coding standards prescribe `AppLayout.astro` for app pages. Currently both Dashboard and Registry have duplicated navbar code and no shared layout. I need to:

1. Create `AppLayout.astro` that wraps `Layout.astro` — handles navbar + left sidebar + content slot
2. Update Dashboard to use it with a two-column layout
3. Update Registry to use it
4. Keep `Layout.astro` as the base HTML skeleton

Let me check if there's a MarketingLayout to understand the layout hierarchy pattern.

Good, I now understand the full layout hierarchy. Let me implement this cleanly.

Now update the Dashboard page to use `AppLayout`.

Now update the Registry page to use `AppLayout`, removing its duplicated navbar.

Now I need to check if the `RegistryBrowser.svelte` component's internal layout works properly within the new `AppLayout`. It currently uses `max-w-[1440px] mx-auto` which should adapt fine since it's in a flex-1 container. But let me also verify the FilterSidebar inside RegistryBrowser doesn't conflict with the new AppLayout sidebar.

The RegistryBrowser uses `<main class="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">` which will work correctly inside the flex-1 content area. The filter sidebar inside RegistryBrowser is a separate component from the AppLayout navigation sidebar — they serve different purposes and don't conflict.

The linter caught a conflict between `lg:static` and `lg:sticky`. I need `lg:sticky` only (it already puts the element in normal flow).

Now let me run the Astro type check to make sure everything compiles.

All 7 errors are the pre-existing ones in `audit.test.ts` — nothing from the new layout files. Zero new errors.

All done. Here's what was implemented:

### New: `AppLayout.astro`

Created at `src/layouts/AppLayout.astro` — wraps the base `Layout.astro` and provides:

- **Top navbar** (sticky) — brand logo, user email, sign out button, mobile hamburger toggle
- **Left sidebar** (sticky, scrollable) — navigation links with icons and active-state highlighting. Currently includes:
  - Dashboard (`/app`)
  - Model Registry (`/app/registry`)
- **Content slot** — flex-1, takes up remaining width
- **Responsive** — sidebar collapses off-screen on mobile with a slide-in/backdrop toggle; sticky on desktop at `w-56`
- **Props** — `title` and `userEmail` passed from each page

### Updated: Dashboard (`/app`)

Simplified from 41 lines to 15 lines — no more inline navbar. Uses `<AppLayout>` with just the content in the slot.

### Updated: Registry (`/app/registry`)

Simplified from 43 lines to 12 lines — removed the entire duplicated navbar + nav section. Uses `<AppLayout>` and just slots in the `<RegistryBrowser>` component.

### Design decisions

- `Layout.astro` stays as the minimal HTML skeleton (head, body, global CSS) — reused by all layouts
- `AppLayout.astro` owns the app chrome (navbar + sidebar) — single source of truth for navigation
- Active nav state determined by URL path matching
- Adding new pages to the sidebar is a one-line addition to the `navItems` array in AppLayout

