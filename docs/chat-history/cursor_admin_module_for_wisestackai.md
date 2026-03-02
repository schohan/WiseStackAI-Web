# Admin module for WiseStackAI
_Exported on 2/19/2026 at 09:17:07 EST from Cursor (2.4.27)_

---

**User**

run these instructions 
----
Task 1.7 — Admin Module
Implements: Superadmin API routes for platform administration

What gets built:

Admin service at src/lib/modules/admin/admin.service.ts
Admin API routes at src/pages/api/admin/
Context files to attach:

docs/00-llm-context/system-summary.md
docs/00-llm-context/coding-standards.md
docs/02-architecture/03-components.md (Platform Administration Modules section)
docs/03-modules/admin/module-context.md
src/lib/middleware/index.ts (the middleware just built in Task 1.6)
Prompt
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/02-architecture/03-components.md (Platform Administration Modules section)
- docs/03-modules/admin/module-context.md
- src/lib/middleware/index.ts (middleware functions)

## Task
Build the admin module for WiseStackAI. This provides Superadmin-only API routes for platform administration.

### What to generate

1. **Admin service** at `src/lib/modules/admin/admin.service.ts`
   - `listOrganizations(db, options)` — paginated list of all organizations with billing status
   - `getOrganizationDetail(db, orgId)` — full org details including member count, team count, usage
   - `getPlatformHealth(db)` — aggregate stats: total orgs, total users, active sessions, recent errors
   - `runMigrations(db)` — triggers the migration runner
   - `runSeeds(db)` — triggers the seed runner

2. **API routes** at `src/pages/api/admin/`
   - `src/pages/api/admin/organizations/index.ts`
     GET — list all organizations (superadmin only)
   - `src/pages/api/admin/organizations/[orgId].ts`
     GET — get organization detail (superadmin only)
   - `src/pages/api/admin/health.ts`
     GET — platform health stats (superadmin only)
   - `src/pages/api/admin/setup.ts`
     POST — run migrations and seeds (superadmin only, or allow if no users exist)

3. Every route:
   - Calls `requireAuth` then `requireSuperadmin` from middleware
   - Returns proper HTTP status codes
   - Logs to audit log for mutations
   - Returns JSON responses with Content-Type header

### Constraints
- All routes require superadmin role — use requireSuperadmin middleware
- The /admin/setup route should also work when no users exist (bootstrap scenario)
- Follow coding-standards.md API route template
- Follow coding-standards.md response conventions (200, 201, 400, 401, 403, etc.)
Verification:

Call GET /api/admin/health as superadmin — returns stats
Call GET /api/admin/health as regular user — returns 403
Call GET /api/admin/organizations — returns list of orgs
Call POST /api/admin/setup — migrations and seeds run successfully


---

**Cursor**

Let me start by reading all the context files.

Now let me look at the middleware implementations and existing modules to understand patterns used in the project.

Let me also look at the audit schema/repository and check for any existing modules to follow their patterns.

Now let me look for any existing migration/seed runner files.

Let me check the seed structure and any existing tests to follow testing patterns.

Now let me check the migration schema and the `Seed` interface from the seeds file.

Now I have full context. Let me build the admin module. I'll start with the admin service, then create all four API routes.

Now let me create all four API routes.

Now let me check for lint errors on the files I created, then build the tests.

No lint errors. Now let me build the test file.

Now let me run the tests.

19 of 21 tests pass. The 2 failures are because the `seed002Superadmin` requires `SUPERADMIN_EMAIL` and `SUPERADMIN_PASSWORD` env vars. Let me fix the seed tests to set those environment variables.

I also need to add `afterAll` to the imports — actually it's already imported. But I need to add `afterEach` or use the nested describe. Let me re-check the import.

Good, `afterAll` is already imported. Now let me run the tests again.

All 21 tests pass. Let me also run the full test suite to make sure nothing is broken.

Only 1 failure — the migration test timed out (5s default) when running in the full suite alongside other tests that share the in-memory MongoDB. Let me increase the timeout for the migration tests.

Also increase timeouts for seed tests since they also run migrations first:

All 168 tests pass across all 6 test files, including all 21 admin module tests.

All done. Here's a summary of what was built:

---

## Task 1.7 — Admin Module Complete

### Files Created

**1. Admin Service** — `src/lib/modules/admin/admin.service.ts`
- `listOrganizations(db, options)` — paginated list of all orgs with member counts and billing status, supports search filtering
- `getOrganizationDetail(db, orgId)` — full org details including member count, team count, and billing info
- `getPlatformHealth(db)` — aggregate stats: total orgs, total users, active sessions, recent errors (last 24h)
- `runAllMigrations(db)` — triggers the migration runner, returns count of migrations applied
- `runAllSeeds(db)` — triggers all seeds with idempotency tracking, returns count of seeds applied

**2. API Routes** — `src/pages/api/admin/`

| Route | Method | Auth | Description |
|---|---|---|---|
| `/api/admin/organizations` | GET | superadmin | Paginated org list (supports `limit`, `offset`, `search` params) |
| `/api/admin/organizations/[orgId]` | GET | superadmin | Org detail with member/team counts and billing |
| `/api/admin/health` | GET | superadmin | Platform health stats |
| `/api/admin/setup` | POST | superadmin or bootstrap | Runs migrations + seeds, audit logs the action |

Every route:
- Calls `requireAuth` then `requireSuperadmin` from middleware
- Returns proper HTTP status codes (200, 400, 401, 403, 404, 500)
- Returns JSON with `Content-Type: application/json`
- The `/admin/setup` route works when no users exist (bootstrap scenario)
- Setup mutations are logged to the audit log

**3. Tests** — `src/test/modules/admin/admin.test.ts`
- **21 tests** covering all service functions: list orgs, org detail, platform health, migrations, seeds
- All **168 tests** across the full suite pass

