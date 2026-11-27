# WiseStackAI — Coding Standards

> Include this file in any LLM prompt that generates or modifies application code to ensure consistent patterns across the codebase.

---

## TypeScript

- Strict mode enabled (`astro/tsconfigs/strict`).
- Always type function parameters and return types for public APIs.
- Use `interface` for object shapes, `type` for unions and intersections.
- Prefer `const` over `let`. Never use `var`.
- Use optional chaining (`?.`) and nullish coalescing (`??`) instead of truthy checks where the value can be `0`, `""`, or `false`.
- No `any` in production code. Use `unknown` and narrow with type guards.

---

## Svelte 5 Components

**Svelte 5 runes only.** Do not use Svelte 4 syntax.

| Do | Do not |
| --- | --- |
| `let x = $state(0)` | `let x = 0` with `$:` reactive |
| `let doubled = $derived(x * 2)` | `$: doubled = x * 2` |
| `$effect(() => { ... })` | `onMount`, `afterUpdate` for reactive side effects |
| `let { title, count = 0 }: Props = $props()` | `export let title` |

### Component template

```svelte
<script lang="ts">
  interface Props {
    label: string;
    value?: number;
    onchange?: (newValue: number) => void;
  }

  let { label, value = 0, onchange }: Props = $props();
  let internal = $state(value);
  let display = $derived(`${label}: ${internal}`);

  function increment() {
    internal++;
    onchange?.(internal);
  }
</script>

<button onclick={increment}>{display}</button>
```

### Component rules

- One component per file.
- File name matches component name: `TeamCard.svelte`.
- Keep components small. Extract logic into `$derived` or utility functions.
- Use TypeScript in all `<script>` blocks (`lang="ts"`).
- Prefer callback props (`onchange`, `onsubmit`) over dispatching custom events.

---

## CSS & Tailwind

### Setup

Tailwind CSS 4.x via the `@tailwindcss/vite` plugin. No `tailwind.config` file — Tailwind v4 uses CSS-native configuration with `@theme` directives.

### File organization

```
apps/control-plane/src/styles/
├── global.css              # Entry point — imports Tailwind + all other files
├── theme.css               # Design tokens: colors, spacing, fonts, radii, shadows
├── base.css                # Reset overrides, typography defaults, scrollbar styling
├── components.css          # Shared UI component classes (buttons, badges, cards, modals, forms)
└── features/
    ├── analyze.css         # Classes scoped to the analyze workflow
    └── dashboard.css       # Classes scoped to dashboards (when needed)
```

**`global.css`** is the single entry point. It imports everything in order:

```css
@import "tailwindcss";
@import "./theme.css";
@import "./base.css";
@import "./components.css";
@import "./features/analyze.css";
```

### Theme (`theme.css`)

Define all design tokens using Tailwind v4's `@theme` directive. Every color, spacing value, font, and shadow used across the app should be a token — not a hard-coded value.

```css
@theme {
  /* Brand colors */
  --color-brand-50: oklch(0.97 0.01 260);
  --color-brand-100: oklch(0.93 0.03 260);
  --color-brand-500: oklch(0.55 0.2 260);
  --color-brand-600: oklch(0.48 0.2 260);
  --color-brand-700: oklch(0.42 0.2 260);

  /* Semantic colors */
  --color-success: oklch(0.6 0.15 155);
  --color-warning: oklch(0.75 0.15 80);
  --color-danger: oklch(0.55 0.2 25);

  /* Typography */
  --font-sans: "Inter", ui-sans-serif, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", ui-monospace, monospace;

  /* Radii */
  --radius-card: 0.75rem;
  --radius-button: 0.5rem;
  --radius-badge: 9999px;

  /* Shadows */
  --shadow-card: 0 1px 3px 0 rgb(0 0 0 / 0.06), 0 1px 2px -1px rgb(0 0 0 / 0.06);
}
```

**Rules:**
- Use theme tokens in utility classes: `bg-brand-500`, `rounded-card`, `shadow-card`.
- Never hard-code hex/rgb colors in components. Use the token name.
- Light/dark mode is handled by Tailwind's `dark:` variant — tokens themselves do not change per mode. Use `dark:bg-gray-900` alongside `bg-white`.

### Base (`base.css`)

Global resets and defaults applied to HTML elements. Keep minimal.

```css
html {
  @apply scroll-smooth antialiased;
}

body {
  @apply bg-white text-slate-900 dark:bg-gray-950 dark:text-slate-100 font-sans;
}

::selection {
  @apply bg-brand-100 text-brand-700;
}
```

### Shared component classes (`components.css`)

Reusable classes for UI primitives used across multiple features. These use `@apply` to compose Tailwind utilities into named classes.

**Naming convention:** BEM-inspired, flat (no deep nesting).
- Block: `.btn`, `.badge`, `.card`, `.modal`
- Modifier: `.btn--primary`, `.btn--secondary`, `.badge--success`
- Element: `.card-header`, `.card-body`, `.modal-panel`

```css
/* Buttons */
.btn {
  @apply inline-flex items-center justify-center font-semibold text-sm
         rounded-button shadow-sm transition-colors focus-visible:outline-2
         focus-visible:outline-offset-2;
}
.btn--primary {
  @apply btn bg-brand-600 text-white px-4 py-2.5
         hover:bg-brand-500 focus-visible:outline-brand-600;
}
.btn--secondary {
  @apply btn border border-slate-300 dark:border-gray-600
         bg-white dark:bg-gray-800 text-slate-700 dark:text-slate-200
         px-4 py-2.5 hover:bg-slate-50 dark:hover:bg-gray-700;
}

/* Cards */
.card {
  @apply rounded-card border border-slate-200 dark:border-gray-700
         bg-white dark:bg-gray-800 shadow-card transition-all duration-200;
}

/* Badges */
.badge {
  @apply inline-flex items-center rounded-badge px-2.5 py-0.5 text-xs font-medium;
}
.badge--success {
  @apply badge bg-emerald-100 text-emerald-800
         dark:bg-emerald-900/50 dark:text-emerald-200;
}
```

### Feature-scoped classes (`features/*.css`)

Classes used only within a specific feature. Prefix with the feature name to avoid collisions.

- `analyze-*` for the analyze workflow
- `dashboard-*` for dashboards
- `admin-*` for admin console

Feature CSS files are imported in `global.css`. Only create a new feature file when a feature has 5+ unique classes that don't belong in `components.css`.

### When to use what

| Situation | Approach | Example |
| --- | --- | --- |
| One-off layout or spacing | Tailwind utilities inline | `class="flex gap-4 p-6"` |
| Repeated UI pattern (buttons, cards, badges) | Named class in `components.css` | `class="btn--primary"` |
| Feature-specific pattern (analyze cards, leaderboard) | Named class in `features/<feature>.css` | `class="analyze-card--workload"` |
| Theme values (colors, fonts, radii) | `@theme` tokens in `theme.css` | `bg-brand-500`, `rounded-card` |
| One-off component-specific style | Svelte `<style>` block (scoped) | Rare — only when truly unique |

### Hierarchy of preference (most preferred first)

1. **Tailwind utility classes** — for layout, spacing, and one-off styling.
2. **Shared component classes** (`components.css`) — for reusable UI primitives.
3. **Feature-scoped classes** (`features/*.css`) — for feature-specific patterns.
4. **Svelte scoped `<style>`** — last resort, only for styles that truly cannot be shared.

### Dark mode

- Use Tailwind's `dark:` variant. No custom dark mode toggle logic in CSS.
- Always define both light and dark variants for background, text, and border colors.
- Pattern: `bg-white dark:bg-gray-900`, `text-slate-700 dark:text-slate-300`, `border-slate-200 dark:border-gray-700`.
- Avoid `dark:` on colors that don't change (e.g., brand-500 may be usable in both modes).

### Svelte component styling rules

- **Do not use `<style>` blocks** for styles that appear in more than one component. Move them to `components.css` or a feature CSS file.
- **Do use `<style>`** for genuinely unique layout that only this component needs (e.g., a custom grid or animation).
- When a Svelte `<style>` block is needed, it is scoped by default. Use `:global()` sparingly and only when intentionally styling slotted or child content.
- Never duplicate `@apply` rules across multiple Svelte `<style>` blocks — extract to a shared CSS file.

```svelte
<!-- Good: uses shared classes from components.css -->
<button class="btn--primary" onclick={handleClick}>Save</button>

<!-- Good: inline Tailwind for one-off layout -->
<div class="flex items-center gap-3 mt-4">
  <span class="badge--success">Active</span>
  <span class="text-sm text-slate-500">{team.name}</span>
</div>

<!-- Avoid: duplicating @apply in component style blocks -->
<style>
  /* Don't do this if .card already exists in components.css */
  .my-card {
    @apply rounded-xl border bg-white shadow-sm;
  }
</style>
```

### CSS naming conventions

| Pattern | Convention | Example |
| --- | --- | --- |
| Shared component block | lowercase noun | `.btn`, `.card`, `.badge`, `.modal` |
| Modifier | `--` suffix | `.btn--primary`, `.badge--warning` |
| Element within block | `-` suffix | `.card-header`, `.modal-panel` |
| Feature-scoped class | `feature-` prefix | `.analyze-card`, `.dashboard-stat` |
| State | `--` suffix describing state | `.card--selected`, `.btn--loading` |

### What not to do with CSS

- Never hard-code color values (`#4f46e5`, `rgb(...)`) in components or CSS files — use theme tokens.
- Never write `<style>` blocks in Svelte for shared patterns (buttons, cards, badges, etc.).
- Never create component-specific CSS files (`TeamCard.css`) — use `components.css` or feature CSS.
- Never use `!important` — fix specificity issues by adjusting class order.
- Never nest selectors deeper than 2 levels in CSS files.
- Never use CSS-in-JS or runtime style injection.

---

## Astro Pages

- `.astro` files for pages and layouts. Svelte for interactive islands.
- Use Astro's `getSession` pattern in frontmatter for auth checks on SSR pages.
- Keep page logic minimal — delegate to API routes for mutations.

```astro
---
// apps/control-plane/src/pages/dashboard.astro
import Layout from "../layouts/Layout.astro";
import { getAuth } from "../lib/auth";

const session = await getAuth().api.getSession({ headers: Astro.request.headers });
if (!session) return Astro.redirect("/");
---
<Layout title="Dashboard">
  <DashboardView client:load userId={session.user.id} />
</Layout>
```

---

## API Routes

- Located at `apps/control-plane/src/pages/api/**/*.ts`.
- Export named functions: `GET`, `POST`, `PUT`, `DELETE`, `PATCH`.
- Accept `APIContext` from Astro. Return `Response` objects.
- Always return JSON with appropriate status codes.
- Tenant-scoped routes: `/api/orgs/[orgId]/...`.

### Route template

```typescript
import type { APIContext } from "astro";
import { getAuth } from "../../../lib/auth";
import { ObjectId } from "mongodb";

export async function GET({ params, request }: APIContext) {
  // 1. Authenticate
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401,
      headers: { "Content-Type": "application/json" },
    });
  }

  // 2. Resolve tenant + check permission
  const orgId = params.orgId;
  // ... membership + permission check ...

  // 3. Execute (scoped to orgId)
  // ... business logic ...

  // 4. Return
  return new Response(JSON.stringify(data), {
    status: 200,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ params, request }: APIContext) {
  // ... auth, validate body, create, audit log, return 201 ...
}
```

### Response conventions

| Status | When |
| --- | --- |
| `200` | Successful GET, PUT, PATCH |
| `201` | Successful POST (resource created) |
| `204` | Successful DELETE (no content) |
| `400` | Invalid input (validation error) |
| `401` | No valid session or API key |
| `403` | Authenticated but lacks permission |
| `404` | Resource not found (within tenant scope) |
| `409` | Conflict (duplicate slug, name uniqueness) |
| `429` | Rate limited |
| `500` | Unexpected server error |

Error response shape:

```json
{ "error": "Human-readable message", "code": "MACHINE_CODE" }
```

---

## Database Access

- Use the MongoDB native driver (`mongodb` package). No ODM (no Mongoose).
- Get database via `getMongoDb()` from `apps/control-plane/src/lib/db-config.ts`.
- Use the repository pattern. One repository class per collection.
- Repository constructor takes `Db` and `organizationId` (for tenant-scoped collections).
- **Every query on a tenant-scoped collection must include `organizationId`.**

### Repository template

```typescript
import { type Db, ObjectId } from "mongodb";

interface CreateTeamInput {
  name: string;
  slug: string;
  description?: string;
  createdBy: ObjectId;
}

export class TeamRepository {
  constructor(private db: Db, private orgId: ObjectId) {}

  async findAll() {
    return this.db.collection("teams")
      .find({ organizationId: this.orgId })
      .toArray();
  }

  async findById(id: ObjectId) {
    return this.db.collection("teams").findOne({
      _id: id,
      organizationId: this.orgId,
    });
  }

  async create(input: CreateTeamInput) {
    const doc = {
      organizationId: this.orgId,
      ...input,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const result = await this.db.collection("teams").insertOne(doc);
    return { _id: result.insertedId, ...doc };
  }

  async update(id: ObjectId, updates: Partial<CreateTeamInput>) {
    return this.db.collection("teams").findOneAndUpdate(
      { _id: id, organizationId: this.orgId },
      { $set: { ...updates, updatedAt: new Date() } },
      { returnDocument: "after" },
    );
  }

  async delete(id: ObjectId) {
    return this.db.collection("teams").deleteOne({
      _id: id,
      organizationId: this.orgId,
    });
  }
}
```

---

## Service Layer

Services contain business logic. They use repositories for data access and enforce business rules.

```typescript
import { type Db, ObjectId } from "mongodb";
import { TeamRepository } from "./team.repository";

export class TeamService {
  private repo: TeamRepository;

  constructor(private db: Db, orgId: ObjectId) {
    this.repo = new TeamRepository(db, orgId);
  }

  async createTeam(input: { name: string; createdBy: ObjectId }) {
    const slug = input.name.toLowerCase().replace(/\s+/g, "-");

    const existing = await this.db.collection("teams").findOne({
      organizationId: this.repo["orgId"],
      slug,
    });
    if (existing) {
      throw new Error("Team name already exists in this organization");
    }

    const team = await this.repo.create({ ...input, slug });

    // Create team_admin membership for creator
    await this.db.collection("memberships").insertOne({
      userId: input.createdBy,
      organizationId: this.repo["orgId"],
      teamId: team._id,
      roleId: await this.getTeamAdminRoleId(),
      createdAt: new Date(),
    });

    return team;
  }

  private async getTeamAdminRoleId(): Promise<ObjectId> {
    const role = await this.db.collection("roles").findOne({ name: "team_admin" });
    if (!role) throw new Error("team_admin role not found");
    return role._id;
  }
}
```

---

## Audit Logging

Every state-changing API call must write an audit log entry. Use this pattern at the end of route handlers (or in audit middleware):

```typescript
await db.collection("auditLogs").insertOne({
  organizationId: new ObjectId(orgId),
  actor: { userId: new ObjectId(session.user.id), type: "user" },
  action: "team.create",
  resourceType: "team",
  resourceId: newTeam._id,
  before: null,
  after: newTeam,
  metadata: {
    ip: request.headers.get("x-forwarded-for") || "unknown",
    userAgent: request.headers.get("user-agent") || "unknown",
  },
  timestamp: new Date(),
});
```

---

## File Organization

| What | Where |
| --- | --- |
| Marketing components | `apps/control-plane/src/marketing/components/*.astro`, `*.svelte` |
| Marketing layouts | `apps/control-plane/src/marketing/layouts/*.astro` |
| Marketing content | `apps/control-plane/src/marketing/content/**` |
| Marketing pages | `apps/control-plane/src/pages/index.astro`, `apps/control-plane/src/pages/pricing.astro`, `apps/control-plane/src/pages/features.astro`, `apps/control-plane/src/pages/blog/` |
| App components | `apps/control-plane/src/components/**/*.svelte` |
| App feature components | `apps/control-plane/src/components/<feature>/*.svelte` |
| Shared UI primitives | `apps/control-plane/src/components/ui/*.svelte` (used by both marketing and app) |
| App pages | `apps/control-plane/src/pages/app/*.astro` |
| API routes | `apps/control-plane/src/pages/api/**/*.ts` |
| Module logic (services, repos) | `apps/control-plane/src/lib/modules/<module>/*.ts` |
| Feature workflow logic | `apps/control-plane/src/lib/features/<feature>/workflows/<workflow>/*.ts` |
| Middleware | `apps/control-plane/src/lib/middleware/*.ts` |
| Shared utilities | `apps/control-plane/src/lib/*.ts` |
| Type definitions | Co-located in module or in `apps/control-plane/src/lib/modules/<module>/<module>.schema.ts` |
| Tests | `apps/control-plane/src/test/**/*.test.ts` |
| CSS entry point | `apps/control-plane/src/styles/global.css` |
| Theme tokens | `apps/control-plane/src/styles/theme.css` |
| Base/reset styles | `apps/control-plane/src/styles/base.css` |
| Shared component classes | `apps/control-plane/src/styles/components.css` |
| Feature-scoped classes | `apps/control-plane/src/styles/features/<feature>.css` |
| Marketing-scoped classes | `apps/control-plane/src/styles/features/marketing.css` |

### Marketing vs App Import Rules

Marketing pages and components are isolated from the application domain:

| Layer | Can import from | Cannot import from |
| --- | --- | --- |
| Marketing components | `apps/control-plane/src/components/ui/`, `apps/control-plane/src/marketing/` | `apps/control-plane/src/components/app/`, `apps/control-plane/src/lib/modules/`, `apps/control-plane/src/lib/features/`, `apps/control-plane/src/lib/middleware/` |
| App components | `apps/control-plane/src/components/`, `apps/control-plane/src/lib/` | `apps/control-plane/src/marketing/` |
| Shared UI (`components/ui/`) | Nothing app-specific | `apps/control-plane/src/lib/modules/`, `apps/control-plane/src/lib/features/`, `apps/control-plane/src/marketing/` |

Marketing pages should be static or SSR-rendered with minimal client JS. They use `MarketingLayout.astro`. App pages use `AppLayout.astro` with auth checks.

---

## Naming Conventions

| Thing | Convention | Example |
| --- | --- | --- |
| Files (TypeScript) | kebab-case | `team.repository.ts` |
| Files (Svelte) | PascalCase | `TeamCard.svelte` |
| Files (Astro) | kebab-case | `dashboard.astro` |
| Classes | PascalCase | `TeamRepository` |
| Functions | camelCase | `createTeam` |
| Interfaces | PascalCase | `CreateTeamInput` |
| Constants | UPPER_SNAKE_CASE | `MAX_TEAMS_PER_ORG` |
| Database collections | camelCase | `goldenDatasets` |
| API routes | kebab-case paths | `/api/orgs/[orgId]/api-keys` |
| Permissions | dot-separated | `team.create` |
| CSS classes (shared) | BEM-inspired: block, block--modifier, block-element | `.btn--primary`, `.card-header` |
| CSS classes (feature) | feature-prefixed | `.analyze-card`, `.dashboard-stat` |
| CSS files (feature) | kebab-case | `analyze.css`, `dashboard.css` |

---

## Testing

- Framework: Vitest with `jsdom` environment.
- Component tests: `@testing-library/svelte`.
- Test files: `apps/control-plane/src/test/**/*.test.ts` or co-located `*.test.ts`.
- Use descriptive test names: `it("should return 403 when user lacks team.create permission")`.
- Mock MongoDB with in-memory collections for unit tests.
- Use real MongoDB (testcontainers or local) for integration tests.

---

## What Not to Do

- Never query a tenant-scoped collection without `organizationId`.
- Never use Svelte 4 syntax (`$:`, `export let`, `writable()`).
- Never store secrets in code, config files, or client bundles.
- Never use `any` in type signatures.
- Never import from a higher module layer into a lower one.
- Never use an ODM (Mongoose) — use the native MongoDB driver.
- Never write to `auditLogs` with update or delete operations — append only.
- Never trust `organizationId` from the client without verifying membership.
- Never hard-code color values — use theme tokens from `theme.css`.
- Never duplicate `@apply` rules across Svelte `<style>` blocks — extract to shared CSS.
- Never create per-component CSS files — use `components.css` or feature CSS files.
- Never import from `apps/control-plane/src/lib/modules/`, `apps/control-plane/src/lib/features/`, or `apps/control-plane/src/components/app/` in marketing pages — marketing has no access to domain logic.
- Never import from `apps/control-plane/src/marketing/` in app components — the app does not depend on marketing code.
