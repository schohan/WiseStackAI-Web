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

## Astro Pages

- `.astro` files for pages and layouts. Svelte for interactive islands.
- Use Astro's `getSession` pattern in frontmatter for auth checks on SSR pages.
- Keep page logic minimal — delegate to API routes for mutations.

```astro
---
// src/pages/dashboard.astro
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

- Located at `src/pages/api/**/*.ts`.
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
- Get database via `getMongoDb()` from `src/lib/db-config.ts`.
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
| Astro pages | `src/pages/*.astro` |
| API routes | `src/pages/api/**/*.ts` |
| Svelte components | `src/components/**/*.svelte` |
| Feature-scoped components | `src/components/<feature>/*.svelte` |
| Module logic (services, repos) | `src/lib/modules/<module>/*.ts` |
| Middleware | `src/lib/middleware/*.ts` |
| Shared utilities | `src/lib/*.ts` |
| Type definitions | Co-located in module or in `src/lib/modules/<module>/<module>.schema.ts` |
| Tests | `src/test/**/*.test.ts` |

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

---

## Testing

- Framework: Vitest with `jsdom` environment.
- Component tests: `@testing-library/svelte`.
- Test files: `src/test/**/*.test.ts` or co-located `*.test.ts`.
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
