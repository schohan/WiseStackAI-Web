# WiseStackAI

A vendor-neutral decision intelligence platform for enterprise AI infrastructure. Teams define requirements once (as presets) and receive continuous, data-driven recommendations for LLM model/provider selection across performance, cost, compliance, and latency dimensions.

**Core workflow:** Browse registry &rarr; Create preset &rarr; Upload golden dataset &rarr; Run evaluation &rarr; Get three-tier recommendation (Performance / Budget / Balanced) &rarr; Monitor for drift.

For the full problem statement and value proposition, see [docs/01-product/problem.md](docs/01-product/problem.md).

---

## Tech Stack

| Layer | Technology | Version |
| --- | --- | --- |
| Framework | Astro (SSR, Node.js adapter) | 5.x |
| UI Components | Svelte 5 (runes only: `$state`, `$derived`, `$effect`, `$props`) | 5.x |
| Styling | Tailwind CSS (v4, `@tailwindcss/vite` plugin) | 4.x |
| Auth | Better Auth (email/password + Google, GitHub, X OAuth) | 1.x |
| Database | MongoDB (native driver, no ODM) | 7.x driver |
| Testing | Vitest + Testing Library | 4.x |
| Language | TypeScript (strict) | 5.x |
| Package Manager | pnpm | &mdash; |
| Runtime | Node.js | 20+ |

---

## Architecture

Modular monolith. A single Astro process serves SSR pages and REST API routes. A background worker handles async jobs (evaluations, drift scans, alerts). Both share the same codebase and data layer.

Multi-tenancy uses a shared MongoDB database with strict tenant isolation &mdash; every query on tenant-scoped data includes `organizationId`.

For the full architecture, see [docs/02-architecture/system-context.md](docs/02-architecture/system-context.md).

---

## Project Structure

```
/
├── docs/                            # All project knowledge (see below)
├── public/                          # Static assets
├── src/
│   │
│   │── marketing/                   # ── Marketing website (public, SEO-optimized) ──
│   │   ├── components/              # Marketing-only Astro & Svelte components
│   │   │   ├── Hero.astro
│   │   │   ├── CTASection.astro
│   │   │   ├── PricingTable.astro
│   │   │   ├── FeatureShowcase.astro
│   │   │   ├── Testimonials.astro
│   │   │   └── NewsletterForm.svelte
│   │   ├── layouts/
│   │   │   └── MarketingLayout.astro  # Marketing page shell (nav, footer, SEO meta)
│   │   └── content/                 # Marketing content collections (blog, changelog)
│   │       └── blog/
│   │
│   ├── components/                  # ── App components (authenticated product) ──
│   │   ├── ui/                      # Global UI primitives (shared by marketing + app)
│   │   ├── auth/                    # Login, register forms
│   │   ├── app/                     # App shell (sidebar, topbar, dashboard)
│   │   ├── registry/                # Model registry browser
│   │   ├── presets/                  # Preset management
│   │   ├── datasets/                # Golden dataset management
│   │   ├── evaluations/             # Evaluation setup and reports
│   │   ├── recommendations/         # Three-tier recommendation views
│   │   ├── decisions/               # Decision history
│   │   ├── members/                 # User/member management
│   │   └── onboarding/              # Onboarding wizard
│   │
│   ├── layouts/                     # Astro layout templates
│   │   ├── Layout.astro             # Base layout (shared HTML head, fonts, global CSS)
│   │   ├── MarketingLayout.astro    # → re-exports from marketing/layouts/ (or extends Layout)
│   │   └── AppLayout.astro          # Authenticated app layout (sidebar, auth check)
│   │
│   ├── lib/                         # Shared logic and utilities
│   │   ├── auth.ts                  # Better Auth server instance
│   │   ├── auth-client.ts           # Better Auth client instance
│   │   ├── auth-state.svelte.ts     # Svelte 5 reactive auth state
│   │   ├── db-config.ts             # MongoDB connection
│   │   ├── db/                      # Migrations and seeds
│   │   │   ├── migration-runner.ts
│   │   │   ├── run-migrations.ts
│   │   │   ├── run-seeds.ts
│   │   │   ├── migrations/
│   │   │   └── seeds/
│   │   ├── middleware/              # Auth, RBAC, tenant context, rate limiter, audit
│   │   └── modules/                 # Domain modules (service + repository + schema)
│   │       ├── audit/
│   │       ├── rbac/
│   │       ├── admin/
│   │       ├── organizations/
│   │       ├── teams/
│   │       ├── memberships/
│   │       ├── invites/
│   │       ├── projects/
│   │       ├── presets/
│   │       ├── golden-datasets/
│   │       ├── evaluations/
│   │       ├── model-registry/
│   │       ├── recommendation-engine/
│   │       ├── billing/
│   │       ├── system-config/
│   │       └── api-keys/
│   │
│   ├── pages/                       # Astro file-based routing
│   │   ├── index.astro              # Marketing: landing page (/)
│   │   ├── pricing.astro            # Marketing: pricing (/pricing)
│   │   ├── features.astro           # Marketing: features (/features)
│   │   ├── blog/                    # Marketing: blog (/blog/*)
│   │   │   ├── index.astro
│   │   │   └── [...slug].astro
│   │   ├── login.astro              # Auth: login (/login)
│   │   ├── register.astro           # Auth: register (/register)
│   │   ├── app/                     # App: authenticated pages (/app/*)
│   │   │   ├── dashboard.astro
│   │   │   ├── registry.astro
│   │   │   ├── presets.astro
│   │   │   ├── datasets.astro
│   │   │   ├── evaluations.astro
│   │   │   ├── decisions.astro
│   │   │   ├── members.astro
│   │   │   └── onboarding.astro
│   │   └── api/                     # API: REST endpoints (/api/*)
│   │       ├── auth/[...all].ts     # Better Auth catch-all
│   │       ├── admin/               # Superadmin operations
│   │       ├── orgs/[orgId]/        # Tenant-scoped APIs
│   │       ├── models/              # Global model registry
│   │       └── providers/           # Global provider registry
│   │
│   ├── styles/                      # CSS
│   │   ├── global.css               # Entry point (imports all others)
│   │   ├── theme.css                # Design tokens (@theme)
│   │   ├── base.css                 # Reset, typography defaults
│   │   ├── components.css           # Shared UI classes (BEM-inspired)
│   │   └── features/               # Feature-scoped CSS
│   │       ├── marketing.css        # Marketing-specific classes (marketing-*)
│   │       └── analyze.css          # Analyze workflow classes
│   │
│   └── test/                        # Vitest tests
│
├── package.json
├── tsconfig.json
└── astro.config.mjs
```

### Route Separation

Astro file-based routing gives clean separation between the public marketing site, the authenticated application, and the API:

| Route | Layer | Layout | Auth Required | Purpose |
| --- | --- | --- | :---: | --- |
| `/` | Marketing | MarketingLayout | No | Landing page |
| `/pricing` | Marketing | MarketingLayout | No | Pricing tiers |
| `/features` | Marketing | MarketingLayout | No | Feature showcase |
| `/blog/*` | Marketing | MarketingLayout | No | Blog content |
| `/login` | Auth | Layout | No | Login form |
| `/register` | Auth | Layout | No | Registration form |
| `/app/*` | Application | AppLayout | Yes | SaaS product UI |
| `/api/*` | API | &mdash; | Yes (most) | REST endpoints |

### Marketing vs App Separation Rules

- **Marketing pages** use `MarketingLayout.astro` and import components only from `src/marketing/components/` and `src/components/ui/`. They are static or SSR-rendered, optimized for SEO, and ship minimal client JS.
- **App pages** use `AppLayout.astro` and import components from `src/components/`. They are interactive Svelte islands behind authentication.
- **Marketing pages never import** from `src/lib/modules/`, `src/lib/middleware/`, or `src/components/app/`. They have no access to domain modules or business logic.
- **Shared UI primitives** in `src/components/ui/` (buttons, inputs, modals) can be used by both marketing and app components.
- **Marketing-specific CSS** goes in `src/styles/features/marketing.css` with the `marketing-` prefix. It does not pollute app styles.

---

## Documentation Structure (`docs/`)

The `docs/` folder is the knowledge backbone of this project. It is organized in numbered layers, each serving a different purpose. Upper layers describe *what* and *why*; lower layers describe *how*. These files are versioned alongside the code and are designed to be included in LLM prompts for code generation.

```
docs/
├── 00-platform/           # Platform-level concerns and system bootstrapping
├── 01-product/            # Product definition: who, what, and why
├── 02-architecture/       # System design: C4 diagrams and technical decisions
├── 03-modules/            # Per-module context (one folder per domain module)
├── 04-llm-context/        # LLM prompt support: summaries, standards, templates
├── 05-project-plan/       # Phased build plan with code-generation prompts
├── archive/               # Previous requirement and architecture iterations
├── research/              # Market research and competitive analysis
├── prompts/               # Records of prompts used to create earlier docs
└── scratch/               # Working notes (not authoritative)
```

### `00-platform/` &mdash; Platform Foundation

System-level use cases that must be implemented before any product feature can function. These cover schema provisioning, RBAC seeding, superadmin bootstrapping, tenant lifecycle, and audit infrastructure.

| File | Purpose |
| --- | --- |
| [system-use-cases.md](docs/00-product/system-use-cases.md) | 12 system use cases (SYS-1 through SYS-12) with dependency map, document structures, implementation priority, and non-functional requirements |
| [project-organization.md](docs/00-platform/project-organization.md) | How the repository is structured for long-term maintainability and LLM regeneration |
| [project-organization-ext.md](docs/00-platform/project-organization-ext.md) | Extended structure for the Astro/Svelte SaaS monolith with route separation strategy |

**How it was created:** Started from a high-level description of what a multi-tenant SaaS platform needs before any features work. Iterated with an LLM to produce complete system use cases with document structures, index definitions, and implementation ordering.

### `01-product/` &mdash; Product Definition

Stable product artifacts that define the problem, the users, and the features.

| File | Purpose |
| --- | --- |
| [problem.md](docs/01-product/problem.md) | Problem statement, market reality, five enterprise pain points, quantified value proposition |
| [personas.md](docs/01-product/personas.md) | Six user personas (Superadmin, Org Admin, AI/ML Engineer, Engineering Leader, Platform Lead, Finance User) |
| [personas-for-marketing.md](docs/01-product/personas-for-marketing.md) | Persona buying triggers and messaging angles for marketing |
| [user-stories-by-module.md](docs/00-product/user-stories-by-module.md) | User stories and UC IDs by module and tier (T0&ndash;T3) |
| [e2e-test-scenarios.md](docs/00-product/e2e-test-scenarios.md) | E2E scenario IDs (F-n) traced to UCs |
| [feature-matrix.md](docs/01-product/feature-matrix.md) | Feature status by area (template, to be filled as features ship) |
| [glossary.md](docs/01-product/glossary.md) | Domain terminology |

**How it was created:** Problem statement was written first from market research. Personas were derived from the problem. Use cases were organized into tiers based on monetization research (what enterprises will pay for first). Each use case follows a structured template (actor, goal, preconditions, flow, postconditions, alternatives).

### `02-architecture/` &mdash; System Architecture

C4-model architecture diagrams and technical design decisions.

| File | Purpose |
| --- | --- |
| [system-context.md](docs/02-architecture/system-context.md) | **Primary architecture reference.** Tech stack, project structure, module map, data model, RBAC model, key patterns, environment variables, prompt usage guide |
| [01-system-context.md](docs/02-architecture/01-system-context.md) | C4 Level 1: System context diagram |
| [02-containers.md](docs/02-architecture/02-containers.md) | C4 Level 2: Container diagram (Astro monolith, MongoDB, background worker) |
| [03-components.md](docs/02-architecture/03-components.md) | C4 Level 3: Component diagram (all modules, middleware chain, background worker jobs, dependency rules) |
| [04-infrastructure.md](docs/02-architecture/04-infrastructure.md) | Deployment and infrastructure |

**How it was created:** Started from the product use cases and tech stack choice (Astro + Svelte + MongoDB). The C4 diagrams were built layer by layer. `system-context.md` was written as the single-document reference that an LLM should read before generating any code.

### `03-modules/` &mdash; Module Context Files

One folder per domain module, each containing a `module-context.md`. These are the regeneration anchors &mdash; if a module's context file is accurate, the code can always be regenerated from it.

```
03-modules/
├── admin/module-context.md
├── api-key/module-context.md
├── audit/module-context.md
├── auth/module-context.md
├── auth/auth-context.md            # Detailed Better Auth integration notes
├── billing/module-context.md
├── compliance/module-context.md
├── drift/module-context.md
├── evaluation/module-context.md
├── golden-dataset/module-context.md
├── invite/module-context.md
├── membership/module-context.md
├── model-registry/module-context.md
├── notification/module-context.md
├── organization/module-context.md
├── preset/module-context.md
├── project/module-context.md
├── rbac/module-context.md
├── recommendation-engine/module-context.md
├── report/module-context.md
├── system-config/module-context.md
├── team/module-context.md
└── webhook/module-context.md
```

Each module context file follows a standard template:

```
# Module: <Name>
## Responsibility      — one sentence
## Public API          — every route with method, path, purpose
## Collections         — every collection the module reads/writes
## Dependencies        — other modules or external services
## Permissions Required — every permission checked
## Invariants          — business rules that must always hold
## Key Files           — main source files with descriptions
```

**How it was created:** Derived from the system use cases (SYS-x) and product use cases (UC-x.x). Each module was identified from the component diagram, then its context was written to capture responsibility, API surface, data ownership, and constraints.

### `04-llm-context/` &mdash; LLM Prompt Support

Files specifically designed to be attached to LLM prompts during code generation or modification.

| File | Purpose |
| --- | --- |
| [system-summary.md](docs/04-llm-context/system-summary.md) | **Start here.** Condensed architecture, stack, module layers, data model, RBAC, key files, personas, release tiers |
| [main-modules-summary.md](docs/04-llm-context/main-modules-summary.md) | Index of all 22 modules with routes, collections, status, and brief descriptions |
| [coding-standards.md](docs/04-llm-context/coding-standards.md) | TypeScript, Svelte 5, CSS/Tailwind, Astro, API routes, database, audit logging, file organization, naming conventions, testing patterns |
| [prompt-templates.md](docs/04-llm-context/prompt-templates.md) | 7 copy-paste prompt templates for common tasks (new module, component, endpoint, tests, migration, modification, context doc) |
| [regeneration-guide.md](docs/04-llm-context/regeneration-guide.md) | How to safely regenerate modules after weeks/months away. Scenarios, update rules, quarterly maintenance checklist, anti-patterns |

**How it was created:** Written after the architecture and module contexts were stable. These are intentionally short, focused summaries optimized for LLM context windows. `system-summary.md` is the single file that should be read before any development session.

### `05-project-plan/` &mdash; Build Plan & Code-Generation Prompts

Phased development plan with ordered task lists and ready-to-use prompts for code generation.

| File | Purpose |
| --- | --- |
| [00-overview.md](docs/05-project-plan/00-overview.md) | Master plan: 3 phases, task-to-use-case mapping, definitions of done |
| [phase-1-foundation.md](docs/05-project-plan/phase-1-foundation.md) | 7 tasks: schema, RBAC seed, superadmin, audit, auth module, middleware, admin module |
| [phase-2-tenant-lifecycle.md](docs/05-project-plan/phase-2-tenant-lifecycle.md) | 8 tasks: organizations, invites, teams, memberships, projects, system config, billing, API keys |
| [phase-3-mvp-features.md](docs/05-project-plan/phase-3-mvp-features.md) | 12 tasks: model registry, presets, datasets, evaluations, recommendations, decision history, app UI |

Each task includes: which use case it implements, what files get built, which context files to attach, a complete prompt for code generation, and verification steps.

**How it was created:** Organized from the implementation priority in `docs/00-product/system-use-cases.md` and the tier structure in `docs/00-product/user-stories-by-module.md`. Tasks are ordered by their dependency graph &mdash; each task's prerequisites are already built by earlier tasks.

---

## How the Documentation Was Built

The documentation follows a top-down creation process:

```
Problem statement & market research
  └─► Personas (who has this problem?)
        └─► Use cases (what do they need to do?)
              └─► Architecture (how will we build it?)
                    └─► Module contexts (what does each piece do?)
                          └─► LLM context files (compressed for code generation)
                                └─► Project plan (ordered tasks with prompts)
```

Each layer was created iteratively with LLM assistance:
1. **Research** (`docs/research/`) &mdash; market analysis, competitive landscape, monetization ranking.
2. **Product** (`01-product/`) &mdash; problem statement, then personas, then use cases structured by tier.
3. **System use cases** (`00-platform/`) &mdash; infrastructure prerequisites derived from product use cases.
4. **Architecture** (`02-architecture/`) &mdash; C4 diagrams built from use cases and tech stack.
5. **Module contexts** (`03-modules/`) &mdash; extracted from the component diagram and use cases.
6. **LLM context** (`04-llm-context/`) &mdash; summaries and standards written from the authoritative docs.
7. **Project plan** (`05-project-plan/`) &mdash; tasks ordered by dependency graph with ready-to-use prompts.

Prompts used to create earlier documentation are recorded in [docs/prompts/](docs/prompts/).

---

## How to Add a New Feature

### 1. Define the feature

Write or update the relevant story in [docs/00-product/user-stories-by-module.md](docs/00-product/user-stories-by-module.md) (and [docs/00-product/system-use-cases.md](docs/00-product/system-use-cases.md) for SYS-*).

### 2. Identify the module

Determine which module(s) the feature belongs to by consulting the [module index](docs/04-llm-context/main-modules-summary.md). If no existing module fits, create a new one.

### 3. Update the module context

Edit or create `docs/03-modules/<module>/module-context.md`. Define the responsibility, routes, collections, dependencies, permissions, and invariants. This is the contract that code is generated from.

### 4. Generate the code

Use the prompt templates from [docs/04-llm-context/prompt-templates.md](docs/04-llm-context/prompt-templates.md). Always attach:
- [system-summary.md](docs/04-llm-context/system-summary.md) &mdash; architecture and stack
- [coding-standards.md](docs/04-llm-context/coding-standards.md) &mdash; patterns and conventions
- The relevant `module-context.md` &mdash; what to build

### 5. Update the summaries

After the code is working:
- Update [main-modules-summary.md](docs/04-llm-context/main-modules-summary.md) if routes, collections, or status changed.
- Update [system-summary.md](docs/04-llm-context/system-summary.md) if the architecture or module map changed.

### 6. Test

Generate tests using Template 4 from the prompt templates. Run with `pnpm test`.

For a detailed walkthrough of all regeneration scenarios (new module, modify existing, regenerate from scratch, upgrade dependency), see [docs/04-llm-context/regeneration-guide.md](docs/04-llm-context/regeneration-guide.md).

---

## Returning After a Break

If you are coming back to this project after weeks or months:

1. Read [docs/04-llm-context/system-summary.md](docs/04-llm-context/system-summary.md) &mdash; 5 minutes to recall the full system.
2. Read [docs/04-llm-context/main-modules-summary.md](docs/04-llm-context/main-modules-summary.md) &mdash; understand current module status and boundaries.
3. Read [docs/04-llm-context/coding-standards.md](docs/04-llm-context/coding-standards.md) &mdash; refresh the patterns before writing code.
4. Read the specific `module-context.md` for whatever you are working on.
5. Follow the [regeneration guide](docs/04-llm-context/regeneration-guide.md) for your scenario.

---

## Commands

All commands are run from the project root.

| Command | Action |
| --- | --- |
| `pnpm install` | Install dependencies |
| `pnpm dev` | Start local dev server at `localhost:4321` |
| `pnpm build` | Build production site to `./dist/` |
| `pnpm preview` | Preview production build locally |
| `pnpm test` | Run Vitest test suite |
| `npx tsx src/lib/db/run-migrations.ts` | Run database migrations |
| `npx tsx src/lib/db/run-seeds.ts` | Run database seed scripts |

---

## Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | No | `mongodb://localhost:27017/wisestackai` | MongoDB connection string |
| `DATABASE_NAME` | No | `wisestackai` | Database name |
| `BETTER_AUTH_URL` | No | `http://localhost:4321` | Base URL for auth callbacks |
| `BETTER_AUTH_SECRET` | Yes (prod) | `change-this-in-production` | Token signing secret |
| `SUPERADMIN_EMAIL` | Yes (seed) | &mdash; | Superadmin account email |
| `SUPERADMIN_PASSWORD` | Yes (seed) | &mdash; | Superadmin account password |
| `GOOGLE_CLIENT_ID` | No | &mdash; | Google OAuth |
| `GOOGLE_CLIENT_SECRET` | No | &mdash; | Google OAuth |
| `GITHUB_CLIENT_ID` | No | &mdash; | GitHub OAuth |
| `GITHUB_CLIENT_SECRET` | No | &mdash; | GitHub OAuth |

---

## Key Principles

- **Documentation is infrastructure.** The `docs/` folder is as important as `src/`. Module context files are the source of truth &mdash; code is regenerable, context is not.
- **Module isolation.** Each module owns its collections and exposes a public service interface. No cross-module internal imports. Lower layers cannot import from higher layers.
- **Tenant isolation.** Every query on tenant-scoped data includes `organizationId`. No exceptions.
- **Audit everything.** Every state-changing operation writes to the append-only audit log.
- **Svelte 5 only.** Use runes (`$state`, `$derived`, `$effect`, `$props`). No Svelte 4 syntax.
- **No ODM.** Use the MongoDB native driver directly. Repository pattern for data access.

For the complete set of conventions, see [docs/04-llm-context/coding-standards.md](docs/04-llm-context/coding-standards.md).


