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
