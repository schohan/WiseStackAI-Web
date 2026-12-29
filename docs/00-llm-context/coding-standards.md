# WiseStackAI — Coding Standards

Attach this file to any prompt that writes or changes application code. Paths below are under `src/` unless they start with `apps/`. When this page and the code disagree, copy the code and fix this page.

## TypeScript

- Strict mode (`astro/tsconfigs/strict`, root `tsconfig.json`).
- Type parameters and return types of exported functions.
- `interface` for object shapes, `type` for unions.
- `const` over `let`; never `var`.
- Use `?.` and `??` where `0`, `""` or `false` are valid values.
- No `any` in production code. Use `unknown` and narrow it.
- Domain errors are classes in the module's `*.schema.ts` (for example `TeamNameConflictError` in `lib/modules/teams/team.schema.ts`). Routes map them to status codes.

## Svelte 5

Runes only. No Svelte 4 syntax.

| Do | Do not |
| --- | --- |
| `let x = $state(0)` | `let x = 0` with `$:` |
| `let doubled = $derived(x * 2)` | `$: doubled = x * 2` |
| `$effect(() => { ... })` for reactive side effects | `afterUpdate`, `beforeUpdate` |
| `let { title, count = 0 }: Props = $props()` | `export let title` |
| Callback props (`onchange`, `onsubmit`) | `createEventDispatcher` |

`onMount` is fine for one-time work after the component mounts (for example a first fetch).

```svelte
<script lang="ts">
  interface Props {
    label: string;
    value?: number;
    onchange?: (value: number) => void;
  }

  let { label, value = 0, onchange }: Props = $props();
  let count = $state(value);
  const display = $derived(`${label}: ${count}`);

  function increment() {
    count++;
    onchange?.(count);
  }
</script>

<button class="btn--primary" onclick={increment}>{display}</button>
```

One component per file, PascalCase file name, `lang="ts"`.

## CSS and Tailwind

Tailwind 4 through `@tailwindcss/vite`. No `tailwind.config`; tokens are in `@theme`.

| File | Holds |
| --- | --- |
| `src/styles/global.css` | Entry point: Tailwind, the class-based `dark` variant, then theme, base, components, marketing |
| `src/styles/theme.css` | Tokens: `brand-*`, surface roles (`canvas`, `surface`, `surface-muted`, `surface-accent`, `line`, `ink`, …), `success`, `warning`, `danger`, `info`, fonts, `radius-card`, `radius-button`, `radius-badge`, `shadow-card`, `shadow-elevated` |
| `src/styles/base.css` | Element defaults |
| `src/styles/components.css` | Shared classes (see "Shared looks" below), plus `.btn--*`, `.modal-panel`, `.form-input`, `.table`, `.page-header`, … |
| `src/styles/features/` | Feature classes. `benchmarks.css` is imported by the benchmark results component; `marketing.css` by `global.css` |

Before writing UI, read the classes below, `src/styles/components.css` and `src/components/ui/`, and reuse them (rule in `AGENTS.md` → "UI and styles"). The comparison page (`src/components/quick-compare/Comparison*.svelte`) is the visual reference. `src/test/styles/shared-styles.test.ts` fails when a screen hand-writes a page title, tab list, switch, section label or a green/rose/blue status colour.

### Shared looks

| Need | Use |
| --- | --- |
| Page heading (h1) and its facts line | `.page-title`, `.page-meta` (or `.page-lede` for a sentence) |
| Section heading (h2) | `.section-title`; inside a card `.card-title` |
| Small uppercase label (PROMPT, DECISION) | `.eyebrow`, `.eyebrow--accent` on an accent panel |
| Content box | `.card` (`.card-header`, `.card-body`, `.card-footer`) |
| Context the reader needs but doesn't act on (prompt, inputs) | `.panel .panel--muted` |
| The decision or main next step (one per page) | `.panel .panel--accent` |
| Actions that lose data or access (archive, delete), last on the page | `.panel .panel--danger` (or `SettingsSection tone="danger"`) |
| A settings page: titled sections with what each does beside its form | `components/ui/SettingsSection.svelte`, one per section, ids for links |
| "On this page" links to a long page's sections | `components/ui/SectionNav.svelte` (`.section-nav`, `.section-nav-link`; `unsaved` marks a section with edits) |
| A dropdown menu (⋯ actions, the project switcher) | `.menu-panel` (place it with `absolute right-0 mt-1 w-48`), `.menu-item` (`aria-current` marks the current one), `.menu-item--danger`, `.menu-divider` |
| What waits on the reader across projects (dashboard, Projects page) | `components/find/NeedsYouPanel.svelte` |
| A watched thing on the Watches page: name, status, switches, details | `components/drift/WatchRow.svelte` with `WatchSwitch.svelte` |
| A short form in a native `<dialog>` | `.dialog` |
| A panel that slides in from the right (guide, record, add form) | `components/shared/GuideSlideOver.svelte` (`wide` for forms). It handles Escape, focus and stacked panels; ask before closing unsaved work with `ConfirmDialog` |
| Help for a screen, or for one part of it | `components/shared/HelpButton.svelte`. The top bar has one for every screen; its words are in `lib/help/topics/` and `lib/help/routes.ts` says which page opens which. A new page needs an entry there (`src/test/help/help-topics.test.ts`). For part of a screen, put the button beside it with a `topic`. Never explain in a popover, a folded paragraph or a second panel |
| The buttons of a form in that panel, kept in view at its bottom | `.drawer-footer` |
| A text box as tall as its text | `use:autogrow={value}` (`lib/autogrow.ts`) on the `<textarea>` |
| Choosing files by button or by dropping them | `components/ui/FileDropZone.svelte` |
| What to do when credits stop a run (add, change the limit, or ask) | `components/shared/CreditAction.svelte`, after the sentence from `creditShortfallText()` |
| A `<details>` menu that closes on an outside click or Escape | `use:dismissable` (`lib/dismissable.ts`) |
| Asking before a delete or discard (never the browser's `confirm()`) | `components/ui/ConfirmDialog.svelte` |
| Inline message | `.notice` + `.notice--danger`, `--warning`, `--success`, `--info`; `.text-error` for a line under a field |
| What changed between two texts (answers, prompt versions) | `components/drift/OutputDiff.svelte` (`lib/word-diff.ts`) |
| Words picked out in a passage (e.g. expected words an answer missed) | `<mark class="text-mark">` |
| A full-page error (404, 500, 503) | `components/shared/ErrorPage.astro`: plain words and the request ID. The error itself goes only in `components/shared/ErrorDetails.astro`, which shows in dev and test alone |
| Status label | `.badge` + `.badge--success`, `--warning`, `--danger`, `--info`, `--neutral` |
| A table column header that sorts | `components/ui/SortHeader.svelte` with `sortRows` (`lib/table-sort.ts`): best first, reversed, then the table's own order |
| Tabs | `components/ui/Tabs.svelte` (`.tab-list`, `.tab`, `.tab-count`) |
| A model to add to or remove from a selection | `components/find/ModelPickRow.svelte` |
| A few exclusive choices in a form, each with a line on what it means or costs | `components/ui/ChoiceCard.svelte`, inside a `<fieldset>` with a `<legend>` |
| 2–4 exclusive views or filters | `components/ui/SegmentedControl.svelte` (`.segmented`, `.segmented-item`, `.segmented--sm`) |
| On/off setting that applies at once | `components/ui/Switch.svelte` (`.switch`); a checkbox when saved with a form |
| How often something repeats, within the run limits, with its cost | `components/ui/FrequencyPicker.svelte` |
| Multi-select filters | `.chip` with `aria-pressed` |
| Share or progress bar | `.meter` + `.meter-fill` (`--success`, `--warning`, `--danger`) |
| Number tile | `.stat`, `.stat-label`, `.stat-value`, `.stat-note` |
| Keyboard hint | `.kbd` |

Colour roles in `theme.css` (`bg-canvas`, `bg-surface`, `bg-surface-muted`, `bg-surface-accent`, `border-line`, `text-ink`, `text-ink-muted`, `text-ink-subtle`) carry their own dark values, so they need no `dark:` pair. Status colours are emerald (success), amber (warning), red (danger) and sky (info) only.

Order of preference: Tailwind utilities for one-off layout → a shared class in `components.css` → a feature file → a scoped Svelte `<style>` block for something truly unique.

- Use tokens (`bg-brand-600`, `rounded-card`, `shadow-card`), not hex or rgb values.
- Dark mode is a class on `<html>` (System / Light / Dark). Give backgrounds, text and borders a `dark:` variant: `bg-white dark:bg-gray-900`.
- Class names: block `.card`, modifier `.btn--primary`, element `.card-title`, feature prefix `.benchmark-*`.
- No `!important`, no per-component CSS files, no CSS-in-JS, no `@apply` duplicated across `<style>` blocks.

## Astro pages

App pages check the session in frontmatter, load the user's org context, and hand data to a Svelte island. Mutations go through API routes.

```astro
---
import AppLayout from "../../layouts/AppLayout.astro";
import MemberManager from "../../components/members/MemberManager.svelte";
import { getAppUserContext } from "../../lib/app-user-context";
import { getAuth } from "../../lib/auth";
import { getMongoDb } from "../../lib/db-config";

export const prerender = false;

const session = await getAuth().api.getSession({ headers: Astro.request.headers });
if (!session) return Astro.redirect("/login");
const ctx = await getAppUserContext(getMongoDb(), session, { request: Astro.request });
if (!ctx.orgId) return Astro.redirect("/app");
---
<AppLayout title="Members — WiseStackAI" orgId={ctx.orgId} permissionKeys={ctx.permissionKeys} ...>
  <MemberManager client:load orgId={ctx.orgId} />
</AppLayout>
```

Real example: `pages/app/members.astro`. Marketing pages use `marketing/layouts/MarketingLayout.astro`.

## API routes

- Files under `pages/api/`. Tenant routes live under `pages/api/orgs/[orgId]/`.
- Export `prerender = false` and named handlers (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`) taking `APIContext` and returning `Promise<Response>`.
- Import the checks from `lib/middleware` (the folder's `index.ts`). Each returns either a value or a ready error `Response`; return the `Response` as is.
  1. `requireAuth(request)`: a cookie session, or a `wsk_` API key in `Authorization: Bearer`.
  2. `resolveTenantContext(db, params, session)`: checks `params.orgId` and the caller's membership (or superadmin); returns the org's `ObjectId`.
  3. `requirePermission(db, session.user.id, orgId, "team.create")`, or `requireAnyPermission(..., ["team.view", "team.manage"])` when several keys grant the same access. Superadmin passes. For an API key, the key must belong to this org and carry the permission too (`lib/middleware/api-key-access.ts`), and the call is audited.
  4. For a flagged feature, `new SystemConfigService(db).isFeatureEnabled(orgId, "enableWebhooks")`, and 403 `FEATURE_DISABLED` when off.
- Business logic goes in a service; the route parses input, calls it, and maps domain errors.

```typescript
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  requireAnyPermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { TeamService } from "../../../../../lib/modules/teams/team.service";
import { TeamNameConflictError, TeamLimitError } from "../../../../../lib/modules/teams/team.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const allowed = await requireAnyPermission(db, session.user.id, orgId, ["team.view", "team.manage"]);
  if (allowed instanceof Response) return allowed;

  return jsonResponse({ teams: await new TeamService(db, orgId).listTeams() });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const allowed = await requirePermission(db, session.user.id, orgId, "team.create");
  if (allowed instanceof Response) return allowed;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body.name !== "string" || !body.name.trim()) {
    return jsonResponse({ error: "name must be a non-empty string", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const team = await new TeamService(db, orgId).createTeam(
      { name: body.name.trim() },
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
    );
    return jsonResponse(team, 201);
  } catch (err) {
    if (err instanceof TeamNameConflictError) return jsonResponse({ error: err.message, code: "TEAM_NAME_CONFLICT" }, 409);
    if (err instanceof TeamLimitError) return jsonResponse({ error: err.message, code: "TEAM_LIMIT_REACHED" }, 403);
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
```

Real examples: `pages/api/orgs/[orgId]/teams/index.ts`, `pages/api/orgs/[orgId]/webhooks/index.ts`.

Each route file defines its own small `jsonResponse` (or `json`) helper; some features share one for their errors (`lib/features/quick-compare/workflows/quick-compare/quick-compare-http.ts`, `lib/modules/prompts/prompt-http.ts`). Every error body has the same shape:

```json
{ "error": "Human-readable message", "code": "MACHINE_CODE" }
```

| Status | When |
| --- | --- |
| 200 / 201 | Read or update / created |
| 202 | Work queued (benchmark run, Quick Compare); the body carries the run id |
| 204 | Deleted, no body |
| 400 | Bad input (`VALIDATION_ERROR`, `INVALID_BODY`) |
| 401 | No session or key (`AUTH_REQUIRED`) |
| 402 | Not enough credits (`INSUFFICIENT_CREDITS`) or a monthly limit (`CREDIT_LIMIT_REACHED`); use `creditRefusal(err)` |
| 403 | No membership, permission, plan limit or feature flag |
| 404 | Not found inside this org |
| 409 | Conflict (duplicate name, a run already active) |
| 500 | Unexpected error |

## Database access

- MongoDB native driver; get the `Db` with `getMongoDb()` from `lib/db-config.ts`. No ODM.
- Each collection has a `*_COLLECTION` constant and a document type in its `*.schema.ts`.
- One repository class per collection. Tenant repositories take `(db, orgId)` and put `organizationId` in every filter and insert (see `lib/modules/teams/team.repository.ts`).
- Services take `(db, orgId)`, own business rules and throw domain errors (see `lib/modules/teams/team.service.ts`).
- Schema changes and indexes go in a numbered migration in `lib/db/migrations/`, registered in its `index.ts`; seeds in `lib/db/seeds/`. Both must be safe to re-run.
- Work longer than a request (model calls, refreshes) is a job: add a type and handler in `lib/modules/job-queue/job-handlers.ts`, and keep only ids in the payload.

## Audit logging

State changes write an audit row through `AuditLogRepository` (`lib/modules/audit/audit.repository.ts`) with an entry from `createAuditEntry` (`lib/modules/audit/audit.helper.ts`), which fills in IP, user agent and a correlation id from the request headers. Add new action names to `AuditAction` in `lib/modules/audit/audit.schema.ts`.

```typescript
await new AuditLogRepository(db).log(createAuditEntry({
  organizationId: orgId,
  actor: { userId: new ObjectId(session.user.id), type: "user" },
  action: "webhook.create",
  resourceType: "webhook",
  resourceId: webhook._id,
  after: { name: webhook.name, url: webhook.url },
  headers: request.headers,
}));
```

Never put secrets, provider keys or dataset content in `before`/`after`. Audit rows are never updated; only the retention purge in the maintenance pass deletes them.

## File organization

| What | Where |
| --- | --- |
| App pages | `pages/app/` |
| API routes | `pages/api/` |
| Marketing pages, layouts, components, content | `pages/` (top level, `blog/`, `docs/`), `marketing/` |
| App components | `components/<area>/` |
| Components shared across areas | `components/shared/` |
| Feature logic | `lib/features/<feature>/workflows/<workflow>/` |
| Platform modules | `lib/modules/<module>/` (`*.schema.ts`, `*.repository.ts`, `*.service.ts`) |
| Request checks | `lib/middleware/` |
| Unit tests | Next to the code (`*.test.ts`) or under `test/` |
| Browser tests | `test/e2e/` at the repo root (Playwright) |

Marketing code may import plain constants and pure helpers (for example plan prices from `lib/features/billing/workflows/accounts/plan-config.ts`) and a few shared Astro pieces. It must not import services, repositories, middleware or `db-config`. App code does not import from `marketing/`.

## Naming

| Thing | Convention | Example |
| --- | --- | --- |
| TypeScript files | kebab-case, role suffix | `team.repository.ts`, `quick-compare-job.ts` |
| Svelte files | PascalCase | `MemberManager.svelte` |
| Astro pages | kebab-case | `model-access.astro` |
| Classes, interfaces | PascalCase | `TeamService`, `CreateTeamInput` |
| Functions | camelCase | `createTeam` |
| Constants | UPPER_SNAKE_CASE | `TEAMS_COLLECTION` |
| Collections | camelCase | `goldenDatasets` |
| API paths | kebab-case | `pages/api/orgs/[orgId]/api-keys/` |
| Permissions | `area.action` | `team.create`, `quickCompare.run` |
| Job types | snake_case | `benchmark_run` |

## Testing

- Vitest (`vitest.config.ts` at the repo root), `node` environment. Run `pnpm test:run`.
- DB tests start MongoMemoryServer through `src/test/helpers/mongodb.ts`.
- Test names say the behavior: `it("returns 403 when the user lacks team.create")`.
- For a route, cover the permission denial and tenant isolation (no data from another org).
- Browser journeys are Playwright specs in `test/e2e/` (`pnpm test:e2e`).
- Type check with `pnpm check`, as CI does. It runs `astro check`, which skips code inside `.svelte` files, and then `svelte-check`, which covers it.

## Do not

- Query a tenant-scoped collection without `organizationId`.
- Trust an org id from the client without `resolveTenantContext`.
- Call a model provider inside a web request, or put a provider key in a job payload.
- Use Svelte 4 syntax, an ODM, or `any`.
- Hard-code colors; use theme tokens.
- Store secrets in code, config files or client bundles.
- Gate a feature on a plan name. Plans differ by limits and credits; features use flags.
