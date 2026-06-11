# WiseStackAI — System Context

This is the single-document architectural context for the WiseStackAI platform. It is designed to be included in LLM prompts when generating or maintaining code for any module. Read this before writing code.

For detailed breakdowns, see: [01-system-context.md](./01-system-context.md) (C4 L1), [02-containers.md](./02-containers.md) (C4 L2), [03-components.md](./03-components.md) (C4 L3), [04-infrastructure.md](./04-infrastructure.md) (deployment), [05-eval-pipeline.md](./05-eval-pipeline.md) (Control Plane vs Execution Plane).

---

## 1. What This Product Is

WiseStackAI is a **vendor-neutral decision intelligence platform** for enterprise AI infrastructure. It helps teams compare, evaluate, and monitor 100+ LLM models across 20+ providers — replacing weeks of manual research with structured, repeatable workflows.

Core capabilities: model registry, scenario presets, progressive scenario-based model discovery, candidate model selections, golden dataset evaluation, three-tier recommendations (Performance / Budget / Balanced), final model selection, drift/new-model watch, compliance controls, TCO dashboards, and an immutable audit trail.

---

## 2. Tech Stack

| Layer | Technology | Version | Notes |
| --- | --- | --- | --- |
| **Framework** | Astro | 5.x | SSR mode with Node.js adapter. Serves pages and API routes in a single process. |
| **UI Components** | Svelte | 5.x | **Svelte 5 syntax only** — use `$state`, `$derived`, `$effect`, `$props`. No Svelte 4 stores or reactive declarations. |
| **Styling** | Tailwind CSS | 4.x | Via `@tailwindcss/vite` plugin. Utility-first. |
| **Auth** | Better Auth | 1.x | Email/password + social OAuth (Google, GitHub, X). Mounted at `/api/auth/*`. Uses MongoDB adapter. |
| **Database** | MongoDB | 7.x driver | MongoDB Atlas in production, local `mongodb://localhost:27017/wisestackai` in development. |
| **Testing** | Vitest | 4.x | With `@testing-library/svelte` for component tests, `jsdom` environment. |
| **Language** | TypeScript | 5.x | Strict mode (`astro/tsconfigs/strict`). |
| **Package Manager** | pnpm | — | Lockfile: `pnpm-lock.yaml` |
| **Runtime** | Node.js | 20+ | Required by `@astrojs/node` adapter |

---

## 3. Architecture Overview

**Pattern:** Modular monolith **for the Control Plane**. One Astro process serves SSR pages and API routes (including **internal callback** routes for evaluations). A separate **Node worker** consumes **BullMQ** jobs from **Redis** and calls the **Execution Plane** (Python + Sandbox, **separate repository**) over HTTP for **custom evaluations**. Execution Plane POSTs **`ExecutionStatusUpdate`**, **`TraceEvent`** batches, and **`EvaluationResult`** back to the web app; it does not write MongoDB. Shared JSON Schemas live in **`contracts/`** (see [`05-eval-pipeline.md`](./05-eval-pipeline.md), [`tasks/eval-implementation-plan.md`](../../tasks/eval-implementation-plan.md)).

```
Browser
  │
  ▼
Astro (SSR + API Routes)  ──►  MongoDB
  │                               ▲
  ├── Better Auth (embedded)      │
  ├── RBAC Middleware              │
  └── Enqueue eval jobs ──►  Redis / BullMQ ──►  Worker
          ▲                                        │
          │         callbacks                     HTTP
          └──────── (status / trace / result) ◄───┘
                                                   ▼
                                        Execution Plane (Python)
                                                   │
                                        AI Provider APIs, Sandbox
```

Other worker jobs (drift/new-model watches, reports, registry refresh) follow the same queue pattern where applicable; only the **evaluation executor** path is split across repos as above.

**Multi-tenancy:** Shared database, strict tenant isolation. Every query on tenant-scoped data **must** include `organizationId`. No exceptions.

**Auth flow:** Better Auth handles registration/login and manages `user`, `session`, `account`, `verification` collections. The application extends this with `memberships` for org/team RBAC.

---

## 4. Project Structure

The codebase separates the public marketing website from the authenticated SaaS application. Marketing pages live under `src/marketing/` and top-level routes (`/`, `/pricing`, `/features`, `/blog`). App pages live under `src/pages/app/` and `src/components/`. Both share `src/components/ui/` for UI primitives and `src/styles/` for theming.

```
/
├── src/
│   ├── marketing/                # Marketing website (public, SEO-optimized)
│   │   ├── components/           # Marketing-only components (Astro + Svelte)
│   │   │   ├── Hero.astro
│   │   │   ├── CTASection.astro
│   │   │   ├── PricingTable.astro
│   │   │   └── FeatureShowcase.astro
│   │   ├── layouts/
│   │   │   └── MarketingLayout.astro
│   │   └── content/              # Content collections (blog, changelog)
│   │       └── blog/
│   │
│   ├── components/               # App components (authenticated product)
│   │   ├── ui/                   # Shared UI primitives (both marketing + app)
│   │   ├── auth/                 # Login, register forms
│   │   ├── app/                  # App shell (sidebar, topbar, dashboard)
│   │   ├── registry/             # Model registry browser
│   │   ├── presets/              # Preset management
│   │   ├── datasets/             # Golden dataset management
│   │   ├── evaluations/          # Evaluation setup and reports
│   │   ├── recommendations/      # Three-tier recommendation views
│   │   ├── decisions/            # Decision history
│   │   ├── members/              # User/member management
│   │   └── onboarding/           # Onboarding wizard
│   │
│   ├── pages/                    # Astro file-based routing
│   │   ├── index.astro           # Marketing: landing (/)
│   │   ├── pricing.astro         # Marketing: pricing (/pricing)
│   │   ├── features.astro        # Marketing: features (/features)
│   │   ├── blog/                 # Marketing: blog (/blog/*)
│   │   ├── login.astro           # Auth: login
│   │   ├── register.astro        # Auth: register
│   │   ├── app/                  # App: authenticated pages (/app/*)
│   │   │   ├── dashboard.astro
│   │   │   ├── registry.astro
│   │   │   ├── presets.astro
│   │   │   ├── datasets.astro
│   │   │   ├── evaluations.astro
│   │   │   ├── decisions.astro
│   │   │   ├── members.astro
│   │   │   └── onboarding.astro
│   │   └── api/                  # REST API endpoints
│   │       ├── auth/[...all].ts  # Better Auth catch-all
│   │       ├── admin/            # Superadmin operations
│   │       ├── orgs/[orgId]/     # Tenant-scoped APIs
│   │       ├── models/           # Global model registry
│   │       └── providers/        # Global provider registry
│   │
│   ├── layouts/                  # Astro layout templates
│   │   ├── Layout.astro          # Base layout (HTML head, fonts, global CSS)
│   │   ├── MarketingLayout.astro # Marketing pages (nav, footer, SEO)
│   │   └── AppLayout.astro       # App pages (sidebar, auth check)
│   │
│   ├── lib/                      # Shared logic and utilities
│   │   ├── auth.ts               # Better Auth server instance (lazy init)
│   │   ├── auth-client.ts        # Better Auth client instance
│   │   ├── auth-state.svelte.ts  # Svelte 5 auth state ($state)
│   │   ├── db-config.ts          # MongoDB connection (lazy init)
│   │   ├── db/                   # Migrations and seeds
│   │   ├── middleware/            # Auth, RBAC, tenant context, rate limiter, audit
│   │   └── modules/              # Domain modules (service + repository + schema)
│   │
│   ├── styles/                   # CSS
│   │   ├── global.css            # Entry point (imports all others)
│   │   ├── theme.css             # Design tokens (@theme)
│   │   ├── base.css              # Reset, typography defaults
│   │   ├── components.css        # Shared UI component classes
│   │   └── features/             # Feature-scoped CSS
│   │       └── marketing.css     # Marketing-specific classes (marketing-*)
│   │
│   └── test/                     # Vitest tests
│
├── docs/
│   ├── 01-platform/              # System use cases, bootstrapping
│   ├── 00-product/               # Personas, use cases, problem, flows
│   ├── 02-architecture/          # C4 diagrams, this file
│   ├── 03-modules/               # Per-module context docs
│   ├── 00-llm-context/           # LLM summaries, coding standards, prompt templates
│   └── 05-project-plan/          # Phased build plan with code-generation prompts
│
├── package.json
├── tsconfig.json
└── astro.config.mjs
```

### Route separation

| Route | Layer | Layout | Auth | Purpose |
| --- | --- | --- | :---: | --- |
| `/` | Marketing | MarketingLayout | No | Landing page |
| `/pricing` | Marketing | MarketingLayout | No | Pricing tiers |
| `/features` | Marketing | MarketingLayout | No | Feature showcase |
| `/blog/*` | Marketing | MarketingLayout | No | Blog content |
| `/login` | Auth | Layout | No | Login |
| `/register` | Auth | Layout | No | Registration |
| `/app/*` | Application | AppLayout | Yes | SaaS product |
| `/api/*` | API | — | Yes (most) | REST endpoints |

Marketing pages import from `src/marketing/components/` and `src/components/ui/` only. They never import from `src/lib/modules/` or `src/components/app/`.

### Target structure for new modules

As the platform grows, feature code should be organized by domain under `src/features/` or directly in `src/lib/` as service/repository pairs. API routes stay under `src/pages/api/`.

```
src/
├── lib/
│   ├── modules/
│   │   ├── organizations/
│   │   │   ├── organization.service.ts
│   │   │   ├── organization.repository.ts
│   │   │   └── organization.schema.ts
│   │   ├── teams/
│   │   ├── memberships/
│   │   ├── invites/
│   │   ├── projects/
│   │   ├── presets/
│   │   ├── datasets/
│   │   ├── evaluations/
│   │   ├── models/
│   │   ├── billing/
│   │   └── audit/
│   └── middleware/
│       ├── auth.ts
│       ├── rbac.ts
│       ├── tenant-context.ts
│       ├── rate-limiter.ts
│       └── audit.ts
```

---

## 5. Module Map

Modules are grouped by dependency layer. Lower layers cannot import from higher layers.

| Layer | Modules | Responsibility |
| --- | --- | --- |
| **Middleware** | Auth, RBAC, Tenant Context, Rate Limiter, Audit | Cross-cutting request processing. No business logic. |
| **Platform Admin** | Admin, System Config | Superadmin operations, feature flags, platform health. |
| **Tenant Lifecycle** | Organization, Team, Membership, Invite | Multi-tenant structure. Org/team CRUD, user invites, RBAC assignments. |
| **Core Domain** | Project, Preset, Dataset, Evaluation, Model Registry, Recommendation Engine | Primary product features. **Scenario presets** with progressive matching, **candidate model selections**, golden datasets, async evaluations on the candidate set, three-tier recommendations, and **final model selection** per scenario. |
| **Governance & Finance** | Compliance, Drift, Billing, Report | Compliance policies and residency filtering; **drift / new-model watch** on selected evaluations and final model selections; subscriptions, credits, tier limits; audit/compliance/financial reports. |
| **Integration** | API Key, Webhook, Notification | Outbound event delivery, programmatic access. |

---

## 6. Data Model Summary

### Global collections (not tenant-scoped)

| Collection | Key Fields | Indexes |
| --- | --- | --- |
| `users` | `_id`, `email`, `name`, `passwordHash` | `email` (unique) |
| `permissions` | `_id`, `key`, `description` | `key` (unique) |
| `roles` | `_id`, `name`, `scope`, `isSystem` | `name` (unique) |
| `rolePermissions` | `_id`, `roleId`, `permissionId` | `(roleId, permissionId)` (unique) |
| `systemConfig` | `_id`, `key`, `value`, `scope`, `scopeId` | `key` |
| `providers` | `_id`, `name`, `slug`, `status` | `slug` (unique) |
| `stagedModels` | `_id`, `providerId`, `identifier`, `status` | `(providerId, identifier)` |

### Tenant-scoped collections (every query must include `organizationId`)

| Collection | Key Fields | Indexes |
| --- | --- | --- |
| `organizations` | `_id`, `name`, `slug`, `ownerId`, `plan`, `status` | `slug` (unique), `ownerId` |
| `teams` | `_id`, `organizationId`, `name`, `slug` | `organizationId` |
| `memberships` | `_id`, `userId`, `organizationId`, `teamId`, `roleId` | `(userId, organizationId, teamId)` (unique) |
| `invites` | `_id`, `organizationId`, `email`, `role`, `token`, `expiresAt` | `token` (unique), `expiresAt` (TTL) |
| `projects` | `_id`, `organizationId`, `teamId`, `name`, `slug` | `(organizationId, teamId)` |
| `presets` | `_id`, `organizationId`, `teamId`, `projectId`, `name` | `(organizationId, teamId)` |
| `goldenDatasets` | `_id`, `organizationId`, `teamId`, `projectId`, `name`, `version` | `(organizationId, teamId)` |
| `evaluations` | `_id`, `organizationId`, `teamId`, `projectId`, `status` | `(organizationId, teamId, createdAt)` |
| `evaluationResults` | `_id`, `evaluationId`, `modelId`, `sampleIndex` | `evaluationId` |
| `billingAccounts` | `_id`, `organizationId`, `plan`, `status` | `organizationId` |
| `compliancePolicies` | `_id`, `organizationId` | `organizationId` |
| `driftAlerts` | `_id`, `organizationId`, `type`, `status` | `(organizationId, status)` |
| `auditLogs` | `_id`, `organizationId`, `actor`, `action`, `timestamp` | `(organizationId, timestamp)` |
| `apiKeys` | `_id`, `organizationId`, `prefix`, `hashedKey`, `status` | `hashedKey` (unique) |

---

## 7. RBAC Model

Authorization uses a membership-based model. Users are global; access is granted through memberships that link a user to an org (and optionally a team) with a role.

### System roles

| Role | Scope | Summary |
| --- | --- | --- |
| `superadmin` | System | Full platform access. Manages tenants, registry, system config. |
| `org_admin` | Organization | Manages org users, teams, billing, API keys. |
| `org_member` | Organization | Base org membership. Can browse registry, view teams. |
| `team_admin` | Team | Manages team projects, presets, datasets, evaluations. Can invite to team. |
| `team_member` | Team | Creates and runs evaluations within team scope. |
| `viewer` | Organization | Read-only access to reports, dashboards, audit logs. |

### Permission check pattern

Every API route must:

1. **Authenticate** — validate session cookie or API key via Better Auth.
2. **Resolve tenant** — extract `organizationId` from URL or session.
3. **Check permission** — load memberships for `(userId, organizationId, teamId?)`, resolve role → permissions, verify the required permission exists.
4. **Scope queries** — include `organizationId` (and `teamId` if applicable) in every database query.

```typescript
// Pseudocode for any API route handler
const session = await getAuth().api.getSession({ headers });
if (!session) return new Response("Unauthorized", { status: 401 });

const orgId = params.orgId;
const membership = await db.collection("memberships").findOne({
  userId: new ObjectId(session.user.id),
  organizationId: new ObjectId(orgId),
});
if (!membership) return new Response("Forbidden", { status: 403 });

const hasPermission = await checkPermission(membership.roleId, "preset.create");
if (!hasPermission) return new Response("Forbidden", { status: 403 });

// All queries scoped to orgId
const presets = await db.collection("presets")
  .find({ organizationId: new ObjectId(orgId) })
  .toArray();
```

---

## 8. Key Patterns and Conventions

### API routes

- Located at `src/pages/api/**/*.ts`.
- Export named functions for HTTP methods: `GET`, `POST`, `PUT`, `DELETE`.
- Accept `APIContext` from Astro. Return `Response` objects.
- Always validate input. Return appropriate HTTP status codes.
- Tenant-scoped routes use the pattern: `/api/orgs/:orgId/...`.

```typescript
// src/pages/api/orgs/[orgId]/teams/index.ts
import type { APIContext } from "astro";

export async function GET({ params }: APIContext) {
  // auth + RBAC + scoped query
  return new Response(JSON.stringify(teams), { status: 200 });
}

export async function POST({ params, request }: APIContext) {
  const body = await request.json();
  // validate, create, audit log
  return new Response(JSON.stringify(team), { status: 201 });
}
```

### Svelte 5 components

- **Always use Svelte 5 runes.** No `$:`, no `let x = writable()`, no `export let`.
- Use `$state()` for reactive state, `$derived()` for computed values, `$effect()` for side effects, `$props()` for component inputs.

```svelte
<script lang="ts">
  interface Props {
    title: string;
    count?: number;
  }

  let { title, count = 0 }: Props = $props();
  let doubled = $derived(count * 2);
</script>

<h1>{title}: {doubled}</h1>
```

### Database access

- Use the MongoDB native driver (`mongodb` package), not an ODM.
- Get the `Db` instance via `getMongoDb()` from `src/lib/db-config.ts`.
- Repository functions accept `Db` and `organizationId` as parameters.
- Every query on tenant-scoped collections includes `organizationId`.

```typescript
export class TeamRepository {
  constructor(private db: Db, private orgId: ObjectId) {}

  async findAll() {
    return this.db.collection("teams")
      .find({ organizationId: this.orgId })
      .toArray();
  }

  async create(data: { name: string; slug: string; createdBy: ObjectId }) {
    return this.db.collection("teams").insertOne({
      organizationId: this.orgId,
      ...data,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
}
```

### Auth integration

- **Server side:** `getAuth()` from `src/lib/auth.ts` — lazy-initialized Better Auth instance.
- **Client side:** `authClient` from `src/lib/auth-client.ts` — Better Auth client.
- **Reactive state:** `src/lib/auth-state.svelte.ts` — Svelte 5 `$state` wrapper around auth client.
- Auth routes are handled by the Better Auth catch-all at `src/pages/api/auth/[...all].ts`.

### Audit logging

Every state-changing operation must write to `auditLogs`:

```typescript
await db.collection("auditLogs").insertOne({
  organizationId,
  actor: { userId, type: "user" },
  action: "team.create",
  resourceType: "team",
  resourceId: newTeam._id,
  after: newTeam,
  metadata: { ip, userAgent, correlationId },
  timestamp: new Date(),
});
```

---

## 9. Environment Variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | No | `mongodb://localhost:27017/wisestackai` | Full MongoDB connection string |
| `DATABASE_NAME` | No | `wisestackai` | Database name |
| `DATABASE_HOST` | No | `localhost` | MongoDB host (if not using DATABASE_URL) |
| `DATABASE_PORT` | No | `27017` | MongoDB port |
| `BETTER_AUTH_URL` | No | `http://localhost:4321` | Base URL for auth callbacks |
| `BETTER_AUTH_SECRET` | Yes (prod) | `change-this-in-production` | Secret for signing tokens |
| `GOOGLE_CLIENT_ID` | No | — | Google OAuth client ID |
| `GOOGLE_CLIENT_SECRET` | No | — | Google OAuth client secret |
| `GITHUB_CLIENT_ID` | No | — | GitHub OAuth client ID |
| `GITHUB_CLIENT_SECRET` | No | — | GitHub OAuth client secret |
| `X_CLIENT_ID` | No | — | X (Twitter) OAuth client ID |
| `X_CLIENT_SECRET` | No | — | X (Twitter) OAuth client secret |

---

## 10. Module Context Template

When creating a new module, add a context file at `docs/03-modules/<module>/module-context.md` following this structure:

```markdown
# Module: <Name>

## Responsibility
One-sentence description of what this module does.

## Public API
- `POST /api/orgs/:orgId/<resource>` — Create
- `GET /api/orgs/:orgId/<resource>` — List
- `GET /api/orgs/:orgId/<resource>/:id` — Get
- `PUT /api/orgs/:orgId/<resource>/:id` — Update
- `DELETE /api/orgs/:orgId/<resource>/:id` — Delete

## Collections
- `<collection>` — primary data store

## Dependencies
- <other module or service>

## Permissions Required
- `<resource>.create`, `<resource>.read`, `<resource>.update`, `<resource>.delete`

## Invariants
- <business rules that must always hold>
```

---

## 11. Prompt Usage Guide

When generating code for a specific module, include this document plus the relevant module context from `docs/03-modules/`. Structure prompts as:

1. **System context** — this document (architecture, stack, patterns).
2. **Module context** — the specific `module-context.md` for the module being worked on.
3. **Task** — what to build, referencing the relevant system use case (SYS-x) or application use case (UC-x.x).

This ensures consistent code regardless of which LLM generates it.
