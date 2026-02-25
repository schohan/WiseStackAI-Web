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
