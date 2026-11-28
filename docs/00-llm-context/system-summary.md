# WiseStackAI — System Summary

> Include this file at the start of any LLM prompt that generates or modifies application code.

---

## Product

WiseStackAI is a vendor-neutral decision intelligence platform for enterprise AI infrastructure. It lets teams define application scenarios once (as scenario workspaces), browse a continuously refreshed model catalog, compare published scores, select candidates, run evaluations, promote final model selections, and receive continuous, data-driven recommendations for LLM model/provider choices across performance, cost, latency, and scenario-fit dimensions.

**Core workflow:** Define scenario workspace → Browse/compare the live catalog (and optional **collections**) → Get ranked matches from **model scoring** → Select models → Add golden dataset (upload, sample catalog, or **synthesis**) → Run evaluation → Get three-tier recommendation (Performance / Budget / Balanced) → Promote final model(s) → Watch for drift and newly released matching models.

**Catalog vs evaluation vs trials:** Catalog **Compare** (`/app/compare`) is a spreadsheet of published registry scores. **Evaluations** are dataset-backed, metric-scored workspace runs. **Model Matcher** are a prompt-and-context bake-off against the top N scored models in a category (workspace **Model Matcher** tab). Phase C ships OpenRouter chat on the Execution Plane (`POST /model-matcher/run`); mock remains the default and the test path. Gated by `enableModelMatcher` + `modelMatcher.read` / `modelMatcher.run`. Live OpenRouter also needs `FEATURE_OPENROUTER_MODEL_MATCHER` + `OPENROUTER_API_KEY` on the EP process. **Prompts** (UC-1.14) are saved in the organization library at `/app/prompts`. They can be shared privately, with a team, or with the organization, and reused in Try this model and Model Matcher. Spec: `docs/03-modules/prompts/module-context.md`.

---

## Architecture

The Astro Control Plane serves SSR pages and API routes and owns auth, RBAC, MongoDB persistence, and admin operations. Registry refresh runs in process. The FastAPI Execution Plane lives at `apps/execution-plane/` and runs evaluations, golden synthesis, and Model Matcher jobs over HTTP. It stores jobs independently. The web app polls, and Python can send evaluation callbacks when configured. The web app resolves `EVALUATION_BACKEND_URL` before `EXECUTION_PLANE_URL`. Local development can use `test/support/execution-plane/`.

See the [runtime diagram](../02-architecture/arch-diagram.md#runtime), [job lifecycle](../02-architecture/05-eval-pipeline.md), and [shared contracts](../../contracts/README.md).

**Multi-tenancy:** Shared MongoDB database. Every tenant-scoped query includes `organizationId`. No exceptions.

---

## Tech Stack

| Component | Technology | Version |
| --- | --- | --- |
| Framework | Astro (SSR, Node.js adapter) | 5.x |
| UI | Svelte 5 (runes only: `$state`, `$derived`, `$effect`, `$props`) | 5.x |
| Styling | Tailwind CSS | 4.x |
| Auth | Better Auth (email/password + Google, GitHub, X OAuth) | 1.x |
| Database | MongoDB (native driver, no ODM) | 7.x driver |
| Testing | Vitest + Testing Library | 4.x |
| Language | TypeScript (strict) | 5.x |
| Package manager | pnpm | — |
| Runtime | Node.js | 20+ |

---

## Module Layers (dependency order, top to bottom)

1. **Middleware** — Auth, RBAC, Tenant Context, Rate Limiter, Audit
2. **Platform Admin** — Admin, System Config, Registry Refresh
3. **Tenant Lifecycle** — Organization, Team, Membership, Invite
4. **Core Domain** — Project, Preset, Evaluation Scenarios, Dataset, Golden Synthesis, Evaluation, Model Matcher, Prompts, Model Registry, Model Scoring, Model Collections, Analysis, Recommendation Engine
5. **Governance & Finance** — Compliance, Drift, Billing, Report
6. **Integration** — API Key, Webhook, Notification

Lower layers cannot import from higher layers. No circular dependencies.

---

## Data Model

**Global collections:** `users`, `permissions`, `roles`, `rolePermissions`, `systemConfig`, `providers`, `stagedModels`, `inferenceModels` (includes persisted `scoring`), `evaluationScenarios`, `registryRefreshJobs`

**Tenant-scoped collections (require `organizationId`):** `organizations`, `teams`, `memberships`, `invites`, `projects`, `presets`, `modelCollections`, `goldenDatasets`, `goldenDatasetVersions`, `goldenSynthesisJobs`, `datasetSourceDocuments`, `evaluations`, `evaluationResults`, `modelMatchers`, `promptTemplates`, `recommendationSets`, `billingAccounts`, `creditUsageRecords`, `compliancePolicies`, `driftAlerts`, `auditLogs`, `apiKeys`

---

## RBAC

Users are global. Access is granted through `memberships` linking a user to an org/team with a role.

| Role | Scope | Access |
| --- | --- | --- |
| `superadmin` | System | Full platform access (registry, scoring weights/boosts, Platform Ops) |
| `org_admin` | Organization | Manage org, users, teams, billing |
| `org_member` | Organization | Browse registry, view teams |
| `team_admin` | Team | Manage team projects, presets, datasets, collections, evaluations |
| `team_member` | Team | Create/run evaluations and trial previews within team |
| `viewer` | Organization | Read-only dashboards, reports, audit |

**Permissions of note:** `modelMatcher.read` / `modelMatcher.run` (Model Matcher preview + mock runs), `collection.create|read|update|delete` (model collections), `prompt.read|create|update|delete` (saved prompts), plus the existing org/team/preset/dataset/evaluation/model/billing/audit set. Full list: [`main-modules-summary.md`](./main-modules-summary.md) §2.

**Every API route must:** authenticate → resolve org → check permission → scope all queries to orgId.

---

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/auth.ts` | Better Auth server instance (lazy init, `getAuth()`) |
| `apps/control-plane/src/lib/auth-client.ts` | Better Auth client instance |
| `apps/control-plane/src/lib/auth-state.svelte.ts` | Svelte 5 reactive auth state |
| `apps/control-plane/src/lib/db-config.ts` | MongoDB connection (`getMongoDb()`, `getDatabaseConfig()`) |
| `apps/control-plane/src/pages/api/auth/[...all].ts` | Better Auth catch-all route |
| `apps/control-plane/src/pages/api/` | All REST API endpoints |
| `apps/control-plane/src/components/` | App Svelte 5 components (authenticated product) |
| `apps/control-plane/src/components/ui/` | Shared UI primitives (used by both marketing and app) |
| `apps/control-plane/src/marketing/components/` | Marketing-only components (public pages) |
| `apps/control-plane/src/marketing/layouts/MarketingLayout.astro` | Marketing page layout (nav, footer, SEO) |
| `apps/control-plane/src/layouts/Layout.astro` | Base page layout |
| `apps/control-plane/src/layouts/AppLayout.astro` | Authenticated app layout (sidebar, auth check) |

## Route Separation

| Route | Layer | Layout | Auth |
| --- | --- | --- | :---: |
| `/`, `/pricing`, `/features`, `/blog/*` | Marketing | MarketingLayout | No |
| `/login`, `/register` | Auth | Layout | No |
| `/app/*` | Application | AppLayout | Yes |
| `/api/*` | API | — | Yes (most) |

Marketing pages import only from `apps/control-plane/src/marketing/` and `apps/control-plane/src/components/ui/`. They never import from `apps/control-plane/src/lib/modules/` or `apps/control-plane/src/components/app/`.

---

## Personas

| Persona | Primary activity |
| --- | --- |
| Superadmin | Provisions tenants, manages global registry (staged/inference/refresh), **Scoring** tab (`/app/admin/registry?tab=scoring`), system config, **Platform Ops** (evals/synthesis/execution plane/registry refresh) |
| Org Admin | Manages org users, teams, billing, SSO |
| AI/ML Engineer | Creates workspaces, browses/compares catalog, manages collections, adds datasets (upload or synthesis), runs evaluations |
| Engineering Leader | Reviews dashboards, approves recommendations, exports reports |
| Platform Lead | Configures compliance policies, cost guardrails, drift monitoring |
| Finance User | Views TCO dashboards, forecasts spend, exports cost reports |

---

## Release Tiers

| Tier | Name | What it unlocks |
| --- | --- | --- |
| T0 | Platform Foundation | Schema, RBAC, tenant provisioning, registry seeding, registry refresh, Platform Ops |
| T1 | Team Plan (MVP) | Scenario workspaces, catalog browse/compare, model collections, model scoring + Trials **preview**, golden datasets (upload or **synthesis**), evaluations, recommendations, final model selection, decision history |
| T2 | Platform / FinOps | TCO dashboards, cost guardrails, drift/new-model watch, financial reports |
| T3 | Enterprise Governance | Compliance policies, audit reports, SSO/SAML, RBAC customization |

---

## Context by task

Attach only what you need so LLM context stays bounded.

| Task | Attach |
| --- | --- |
| **Any codegen** | `system-summary.md`, `coding-standards.md` |
| **Module work (new or change)** | Above + `03-modules/<module>/module-context.md` + the relevant sections of `00-product/user-stories-by-module.md` for the UC IDs that module implements. If the module implements a SYS-x, attach the relevant section of `00-product/system-use-cases.md`. |
| **New Svelte/UI only** | system-summary + coding-standards; optionally the UC slice from `user-stories-by-module.md` for the feature being built. |
| **No need to attach** | Entire `user-stories-by-module.md` or all of `03-modules` for a single-module task. |

---

## Shared vs module code

- **Shared:** DB connection and migrations, auth client, RBAC helpers, audit logger, shared UI (`apps/control-plane/src/components/ui/`), email/notification client. Lives in `apps/control-plane/src/lib/` (e.g. `db`, `auth`, middleware) or shared services.
- **Feature/module:** Domain logic, repositories, and API routes for a capability live under `apps/control-plane/src/lib/modules/<module>/` and `apps/control-plane/src/pages/api/...` for that module. Create/change files only in the target module plus shared layers when the task explicitly requires it.

---

## Reference Documents

| Topic | Location |
| --- | --- |
| System use cases (SYS-1 to SYS-12) | `docs/00-product/system-use-cases.md` |
| User stories / application UCs (UC-0.x to UC-3.x, UC-P.*) | `docs/00-product/user-stories-by-module.md` |
| Golden synthesis (UC-1.12) | `docs/00-product/golden-synthesis.md` |
| Platform Ops (UC-0.6) | `docs/00-product/platform-ops.md` |
| Model scoring (Phase A ranking) | `docs/03-modules/model-scoring/module-context.md` |
| Model trials (Phase C OpenRouter) | `docs/03-modules/model-matcher/module-context.md` |
| Model collections | `docs/03-modules/model-collections/module-context.md` |
| E2E scenarios (F-n) | `docs/00-product/e2e-test-scenarios.md` |
| Personas | `docs/00-product/personas.md` |
| Problem statement | `docs/00-product/problem.md` |
| C4 architecture diagrams | `docs/02-architecture/01-*.md` … `04-*.md`, plus **`05-eval-pipeline.md`** |
| Product requirements (summary) | `docs/00_-requirements/product-requirements-document.md` |
| Eval implementation (web + mock plan) | `docs/plans/eval-implementation-plan.md`, `docs/plans/eval-phased-implementation-plan.md` |
| Full system context (with code patterns) | `docs/02-architecture/system-context.md` |
| Per-module context | `docs/03-modules/<module>/module-context.md` |
| Coding standards | `docs/00-llm-context/coding-standards.md` |
