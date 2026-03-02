# Phase 1 — Foundation & Scaffolding

Build the database schema, authentication, authorization, audit infrastructure, and admin module. After this phase, the superadmin can log in, the middleware chain is operational, and all seed data is in place.

---

## Task Dependency Graph

```
1.1 Initialize Schema
 └─► 1.2 Seed RBAC
       └─► 1.3 Bootstrap Superadmin
             └─► 1.4 Audit Infrastructure
                   └─► 1.5 Auth Module (Better Auth)
                         └─► 1.6 Middleware Chain
                               └─► 1.7 Admin Module
```

---

## Task 1.1 — Initialize Database Schema & Indexes

**Implements:** SYS-2 (Initialize Database Schema & Indexes)

**What gets built:**
- Migration runner utility at `src/lib/db/migration-runner.ts`
- Migration script at `src/lib/db/migrations/001-init-schema.ts`
- All collections and indexes defined in the system use cases document

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/02-architecture/system-context.md` (Section 6: Data Model Summary)
- `docs/01-platform/use-cases-system.md` (SYS-2 section)

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/02-architecture/system-context.md (Section 6: Data Model Summary)
- docs/01-platform/use-cases-system.md (SYS-2: Initialize Database Schema & Indexes)

## Task
Implement SYS-2: Initialize Database Schema & Indexes for the WiseStackAI platform.

### What to generate

1. **Migration runner** at `src/lib/db/migration-runner.ts`
   - Connects to MongoDB using `getMongoDb()` from `src/lib/db-config.ts`
   - Tracks applied migrations in a `_migrations` collection (name, version, appliedAt)
   - Runs pending migrations in order
   - Each migration is idempotent — safe to re-run
   - Logs each step (collection created, index created, skipped if exists)
   - Can be called from a CLI script or on application startup

2. **Initial migration** at `src/lib/db/migrations/001-init-schema.ts`
   - Creates all collections listed in system-context.md Section 6:
     Global: users, permissions, roles, rolePermissions, systemConfig, providers, models
     Tenant-scoped: organizations, teams, memberships, invites, projects, presets, goldenDatasets, evaluations, evaluationResults, billingAccounts, compliancePolicies, driftAlerts, auditLogs, apiKeys
   - Creates unique indexes: users.email, organizations.slug, invites.token, permissions.key, roles.name, apiKeys.hashedKey
   - Creates compound indexes: memberships(userId, organizationId, teamId), projects(organizationId, teamId), auditLogs(organizationId, timestamp), evaluations(organizationId, teamId, createdAt), rolePermissions(roleId, permissionId)
   - Creates TTL index on invites.expiresAt

3. **CLI entry point** at `src/lib/db/run-migrations.ts`
   - Script that can be run with `npx tsx src/lib/db/run-migrations.ts`
   - Calls the migration runner and exits

### Constraints
- Use MongoDB native driver (no Mongoose)
- All operations must be idempotent
- Use `createIndex` with error handling for "index already exists"
- Use `createCollection` with error handling for "collection already exists"
- Track migration version to prevent re-execution
- Follow coding-standards.md patterns (TypeScript strict, naming conventions)
```

**Verification:**
- Run the migration script — all collections and indexes are created
- Run it again — no errors, nothing duplicated

---

## Task 1.2 — Seed RBAC Roles & Permissions

**Implements:** SYS-3 (Seed RBAC Roles & Permissions)

**What gets built:**
- Seed script at `src/lib/db/seeds/001-rbac.ts`
- Permission and role type definitions at `src/lib/modules/rbac/rbac.schema.ts`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-3 section — full permissions and roles tables)
- `docs/03-modules/rbac/module-context.md`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-3: Seed RBAC Roles & Permissions)
- docs/03-modules/rbac/module-context.md

## Task
Implement SYS-3: Seed RBAC Roles & Permissions for the WiseStackAI platform.

### What to generate

1. **Type definitions** at `src/lib/modules/rbac/rbac.schema.ts`
   - Interface for Permission document: { _id, key, description, createdAt }
   - Interface for Role document: { _id, name, scope, description, isSystem, createdAt }
   - Interface for RolePermission document: { _id, roleId, permissionId }
   - Constant arrays for all permission keys and role definitions from use-cases-system.md SYS-3

2. **Seed script** at `src/lib/db/seeds/001-rbac.ts`
   - Seeds all 37 permissions listed in SYS-3 (org.create, org.manage, ..., apikey.revoke)
   - Seeds all 6 system roles: superadmin, org_admin, org_member, team_admin, team_member, viewer
   - Creates rolePermissions mappings according to the System Roles table in SYS-3
   - Each role gets exactly the permissions listed in use-cases-system.md
   - Script is idempotent: checks if permission/role exists before inserting (by key/name)

3. **Seed runner** at `src/lib/db/run-seeds.ts`
   - Runs all seed scripts in order
   - Can be run with `npx tsx src/lib/db/run-seeds.ts`

### Constraints
- Use MongoDB native driver
- Idempotent: safe to re-run without duplicating data
- System roles have `isSystem: true` and cannot be deleted by org admins
- Permission keys use dot-notation: `resource.action`
- Follow coding-standards.md patterns
```

**Verification:**
- Run the seed script — all permissions, roles, and mappings exist
- Query `roles` collection — 6 system roles present
- Query `permissions` collection — 37+ permissions present
- Query `rolePermissions` — each role has correct permission set

---

## Task 1.3 — Bootstrap Superadmin Account

**Implements:** SYS-1 (Bootstrap Superadmin Account)

**What gets built:**
- Seed script at `src/lib/db/seeds/002-superadmin.ts`
- Updated seed runner to include superadmin seed

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-1 section)
- `docs/03-modules/auth/module-context.md`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-1: Bootstrap Superadmin Account)
- docs/03-modules/auth/module-context.md

## Task
Implement SYS-1: Bootstrap Superadmin Account for the WiseStackAI platform.

### What to generate

1. **Seed script** at `src/lib/db/seeds/002-superadmin.ts`
   - Reads superadmin credentials from environment variables:
     SUPERADMIN_EMAIL (required)
     SUPERADMIN_PASSWORD (required)
     SUPERADMIN_NAME (optional, defaults to "Superadmin")
   - Checks if a user with this email already exists — if so, skip
   - Creates a user document in the `users` collection (email, name, passwordHash)
   - Password must be hashed using the same algorithm Better Auth uses (bcrypt or the configured hash)
   - Creates a membership document with the `superadmin` role (no organizationId scope — system-wide)
   - Logs the bootstrap event to `auditLogs` with actor type "system"
   - Aborts with a clear error if required env vars are missing

2. **Update** `src/lib/db/run-seeds.ts` to run 002-superadmin after 001-rbac

### Important
- The superadmin user must be compatible with Better Auth's user collection schema.
  Better Auth creates users with fields: id, email, name, emailVerified, image, createdAt, updatedAt.
  The seed script should create a user document that Better Auth can recognize.
- If Better Auth uses its own hashing, use the same utility.
  Check how Better Auth's MongoDB adapter stores users and match that format exactly.
- The membership document links userId to the superadmin roleId (from the roles collection).

### Constraints
- Idempotent: safe to re-run
- Never log the password
- Use environment variables for credentials — never hard-code
- Follow coding-standards.md patterns
```

**Verification:**
- Set env vars and run seeds — superadmin user exists
- Log in via Better Auth with superadmin credentials — session is created
- Query `memberships` — superadmin has the `superadmin` role

---

## Task 1.4 — Initialize Audit Log Infrastructure

**Implements:** SYS-12 (Initialize Audit Log Infrastructure)

**What gets built:**
- Audit module at `src/lib/modules/audit/`
- Audit log schema, repository, and helper functions

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/01-platform/use-cases-system.md` (SYS-12 section)
- `docs/03-modules/audit/module-context.md`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-12: Initialize Audit Log Infrastructure)
- docs/03-modules/audit/module-context.md

## Task
Implement SYS-12: Initialize Audit Log Infrastructure for the WiseStackAI platform.

### What to generate

1. **Schema** at `src/lib/modules/audit/audit.schema.ts`
   - Interface for AuditLogEntry:
     { _id, organizationId, actor: { userId, type: "user"|"system"|"apikey" },
       action, resourceType, resourceId, before, after,
       metadata: { ip, userAgent, correlationId }, timestamp }
   - Type for AuditAction (string union or enum of known actions: "user.create", "team.create", etc.)
   - Collection name constant: "auditLogs"

2. **Repository** at `src/lib/modules/audit/audit.repository.ts`
   - Constructor takes Db (audit logs can be org-scoped or system-scoped)
   - Methods:
     log(entry): insert one audit entry — append only, no update/delete
     findByOrg(orgId, options: { from?, to?, action?, actorId?, limit, offset }): paginated query
     findByResource(orgId, resourceType, resourceId): all entries for a resource
   - All queries on org-scoped entries include organizationId

3. **Helper** at `src/lib/modules/audit/audit.helper.ts`
   - `createAuditEntry(params)` — convenience function that constructs a full AuditLogEntry from request context
   - Extracts IP from `x-forwarded-for` header, user agent from headers
   - Generates a correlation ID if not provided
   - Used by API routes and middleware to log actions consistently

### Constraints
- Audit logs are append-only: no update or delete operations
- Use MongoDB native driver
- Every entry includes timestamp (server-side, not client-provided)
- Follow coding-standards.md patterns
```

**Verification:**
- Call `log()` with a test entry — document appears in `auditLogs` collection
- Query by org, date range, action — correct results returned
- No update/delete methods exist on the repository

---

## Task 1.5 — Auth Module (Better Auth Integration)

**Implements:** Auth infrastructure for the entire platform

**What gets built:**
- Auth server configuration at `src/lib/auth.ts` (update existing)
- Auth client at `src/lib/auth-client.ts` (update existing)
- Auth state for Svelte at `src/lib/auth-state.svelte.ts` (update existing)
- Auth catch-all route at `src/pages/api/auth/[...all].ts` (update existing)
- Auth module schema at `src/lib/modules/auth/auth.schema.ts`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/02-architecture/system-context.md` (Section 8: Key Patterns — Auth integration)
- `docs/03-modules/auth/module-context.md`
- `docs/03-modules/auth/auth-context.md`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/02-architecture/system-context.md (Section 8: Auth integration)
- docs/03-modules/auth/module-context.md
- docs/03-modules/auth/auth-context.md

## Task
Set up the auth module for the WiseStackAI platform using Better Auth.

### What to generate

1. **Auth server** at `src/lib/auth.ts`
   - Lazy-initialized Better Auth instance via `getAuth()` function
   - Uses MongoDB adapter connected via `getMongoDb()`
   - Configures email/password authentication
   - Configures social providers (Google, GitHub, X) using env vars (optional — gracefully skip if not configured)
   - Sets BETTER_AUTH_URL from env var or defaults to http://localhost:4321
   - Sets BETTER_AUTH_SECRET from env var

2. **Auth client** at `src/lib/auth-client.ts`
   - Better Auth client instance for browser use
   - Configured with the base URL

3. **Auth state** at `src/lib/auth-state.svelte.ts`
   - Svelte 5 reactive wrapper around the auth client
   - Uses $state() for session data
   - Exports a function to check if user is authenticated
   - Exports reactive session/user state

4. **Catch-all route** at `src/pages/api/auth/[...all].ts`
   - Handles all Better Auth routes (login, register, logout, OAuth callbacks, session)
   - Delegates to `getAuth().handler`

5. **Auth schema** at `src/lib/modules/auth/auth.schema.ts`
   - TypeScript interfaces for the Better Auth collections: User, Session, Account, Verification
   - These reflect what Better Auth creates — for type safety when querying

### Constraints
- Better Auth manages its own collections (user, session, account, verification)
- The application extends this with `memberships` for org/team RBAC
- Lazy initialization: don't connect to DB until first request
- Follow coding-standards.md patterns
- Use Svelte 5 runes only in auth-state.svelte.ts
```

**Verification:**
- Start the dev server — no errors
- Register a new user via `/api/auth/sign-up/email` — user created in MongoDB
- Log in via `/api/auth/sign-in/email` — session cookie returned
- Access session via `getAuth().api.getSession({ headers })` — returns user data

---

## Task 1.6 — Middleware Chain

**Implements:** Cross-cutting request processing (auth, RBAC, tenant context, rate limiter, audit)

**What gets built:**
- Auth middleware at `src/lib/middleware/auth.ts`
- RBAC middleware at `src/lib/middleware/rbac.ts`
- Tenant context middleware at `src/lib/middleware/tenant-context.ts`
- Rate limiter at `src/lib/middleware/rate-limiter.ts`
- Audit middleware at `src/lib/middleware/audit.ts`
- Middleware helper/compositor at `src/lib/middleware/index.ts`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/02-architecture/system-context.md` (Section 7: RBAC Model, Section 8: Key Patterns)
- `docs/02-architecture/03-components.md` (Middleware Chain section)
- `docs/03-modules/rbac/module-context.md`

### Prompt

```
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/02-architecture/system-context.md (Section 7: RBAC Model, Section 8: Key Patterns)
- docs/02-architecture/03-components.md (Middleware Chain section)
- docs/03-modules/rbac/module-context.md

## Task
Build the middleware chain for the WiseStackAI platform. These are utility functions used inside API route handlers (not Astro middleware — Astro routes call these explicitly).

### What to generate

1. **Auth middleware** at `src/lib/middleware/auth.ts`
   - `requireAuth(request)` — validates session cookie via Better Auth. Returns session object or throws/returns 401 response.
   - `optionalAuth(request)` — returns session or null (for public routes that benefit from knowing the user).

2. **RBAC middleware** at `src/lib/middleware/rbac.ts`
   - `requirePermission(db, userId, orgId, permission)` — loads memberships for (userId, orgId), resolves role → permissions via rolePermissions, checks if the required permission exists. Returns membership or throws/returns 403.
   - `requireSuperadmin(db, userId)` — checks if user has a superadmin membership (no org scope). Returns membership or throws/returns 403.
   - Uses `roles`, `rolePermissions`, `permissions`, and `memberships` collections.

3. **Tenant context** at `src/lib/middleware/tenant-context.ts`
   - `resolveTenantContext(params, session)` — extracts orgId from URL params (e.g., params.orgId). Validates it's a valid ObjectId. Optionally validates the org exists. Returns orgId as ObjectId.
   - Validates that the authenticated user has at least one membership in the org.

4. **Rate limiter** at `src/lib/middleware/rate-limiter.ts`
   - Simple in-memory rate limiter (can be replaced with Redis later)
   - `checkRateLimit(orgId, userId)` — enforces per-org and per-user request limits
   - Returns 429 if limit exceeded

5. **Audit middleware** at `src/lib/middleware/audit.ts`
   - `logAudit(db, entry)` — wrapper around the audit repository's log function
   - Accepts the standard audit entry shape from audit.schema.ts
   - Used at the end of route handlers after successful mutations

6. **Barrel export** at `src/lib/middleware/index.ts`
   - Re-exports all middleware functions for convenient importing

### Constraints
- These are NOT Astro middleware — they are utility functions called inside route handlers
- Each function is independent and composable
- Follow the permission check pattern from system-context.md Section 7
- Use MongoDB native driver
- Follow coding-standards.md patterns
```

**Verification:**
- Call `requireAuth` with valid session headers — returns session
- Call `requireAuth` without headers — returns 401
- Call `requirePermission` with superadmin user — passes for any permission
- Call `requirePermission` with org_member — passes for `model.browse`, fails for `team.create`

---

## Task 1.7 — Admin Module

**Implements:** Superadmin API routes for platform administration

**What gets built:**
- Admin service at `src/lib/modules/admin/admin.service.ts`
- Admin API routes at `src/pages/api/admin/`

**Context files to attach:**
- `docs/00-llm-context/system-summary.md`
- `docs/00-llm-context/coding-standards.md`
- `docs/02-architecture/03-components.md` (Platform Administration Modules section)
- `docs/03-modules/admin/module-context.md`
- `src/lib/middleware/index.ts` (the middleware just built in Task 1.6)

### Prompt

```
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
```

**Verification:**
- Call `GET /api/admin/health` as superadmin — returns stats
- Call `GET /api/admin/health` as regular user — returns 403
- Call `GET /api/admin/organizations` — returns list of orgs
- Call `POST /api/admin/setup` — migrations and seeds run successfully

---

## CSS & Layout Foundation (parallel with above)

While building the backend, set up the CSS foundation that all UI components will use.

### Prompt

```
## Context files (attached)
- docs/00-llm-context/coding-standards.md (CSS & Tailwind section — full details)
- docs/00-llm-context/system-summary.md

## Task
Set up the CSS foundation for the WiseStackAI application following the coding standards.

### What to generate

1. **Theme** at `src/styles/theme.css`
   - Tailwind v4 @theme directive with all design tokens
   - Brand colors (blue/indigo palette), semantic colors (success, warning, danger)
   - Typography (Inter for sans, JetBrains Mono for mono)
   - Border radii (card, button, badge)
   - Shadows (card, elevated)

2. **Base** at `src/styles/base.css`
   - HTML/body defaults with dark mode support
   - Selection colors
   - Smooth scrolling, antialiasing

3. **Components** at `src/styles/components.css`
   - Buttons: .btn, .btn--primary, .btn--secondary, .btn--danger, .btn--ghost
   - Cards: .card, .card-header, .card-body
   - Badges: .badge, .badge--success, .badge--warning, .badge--danger, .badge--info
   - Modals: .modal, .modal-panel, .modal-header, .modal-body, .modal-footer
   - Forms: .form-group, .form-label, .form-input, .form-select, .form-error
   - Tables: .table, .table-header, .table-row, .table-cell

4. **Update** `src/styles/global.css` to import in order:
   @import "tailwindcss";
   @import "./theme.css";
   @import "./base.css";
   @import "./components.css";

### Constraints
- Follow coding-standards.md CSS section exactly
- Use BEM-inspired naming: .block, .block--modifier, .block-element
- All colors from @theme tokens — no hard-coded hex values
- Dark mode support on all components using dark: variant
- No component-specific CSS files
```

**Verification:**
- Application builds without CSS errors
- Theme tokens are available as Tailwind utilities (bg-brand-500, etc.)
- Shared component classes render correctly in both light and dark mode
