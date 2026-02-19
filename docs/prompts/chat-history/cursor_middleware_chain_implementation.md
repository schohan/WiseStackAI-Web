# Middleware chain implementation for WiseStackAI
_Exported on 2/19/2026 at 00:19:37 EST from Cursor (2.4.27)_

---

**User**

Run these instructions:
---

Task 1.6 — Middleware Chain
Implements: Cross-cutting request processing (auth, RBAC, tenant context, rate limiter, audit)

What gets built:

Auth middleware at src/lib/middleware/auth.ts
RBAC middleware at src/lib/middleware/rbac.ts
Tenant context middleware at src/lib/middleware/tenant-context.ts
Rate limiter at src/lib/middleware/rate-limiter.ts
Audit middleware at src/lib/middleware/audit.ts
Middleware helper/compositor at src/lib/middleware/index.ts
Context files to attach:

docs/04-llm-context/system-summary.md
docs/04-llm-context/coding-standards.md
docs/02-architecture/system-context.md (Section 7: RBAC Model, Section 8: Key Patterns)
docs/02-architecture/03-components.md (Middleware Chain section)
docs/03-modules/rbac/module-context.md
Prompt
## Context files (attached)
- docs/04-llm-context/system-summary.md
- docs/04-llm-context/coding-standards.md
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
Verification:

Call requireAuth with valid session headers — returns session
Call requireAuth without headers — returns 401
Call requirePermission with superadmin user — passes for any permission
Call requirePermission with org_member — passes for model.browse, fails for team.create

---

**Cursor**

Let me read all the context files and explore the existing codebase structure.

Now let me explore the existing codebase to understand the current patterns — specifically the auth module, RBAC schemas, audit module, and db config.

Now I have a thorough understanding of the existing codebase. Let me build all the middleware files.

Now let me create all the middleware files.

Now let me check for lint errors and write the comprehensive test file.

Good, no lint errors. Now let me write the test file.

Now let me run the tests.

The test failures are because the fake session uses `"user-1"` as the user ID, but `ObjectId` requires a 24-character hex string. Let me fix the test.

Also update the auth test assertions to use the ObjectId string:

Now let me run the tests again.

All 31 tests pass. Let me also run the full test suite to make sure nothing is broken.

All 147 tests pass across 5 test files, including the 31 new middleware tests.

All done. Here's a summary of what was built:

## Middleware Chain — Task 1.6

### Files Created

**`src/lib/middleware/auth.ts`** — Auth middleware with two functions:
- `requireAuth(request)` — validates session cookie via Better Auth; returns `AuthSession` or a 401 `Response`
- `optionalAuth(request)` — returns `AuthSession` or `null` for public routes
- Exports `AuthSession`, `AuthUser`, and `AuthSessionData` interfaces

**`src/lib/middleware/rbac.ts`** — RBAC middleware with two functions:
- `requirePermission(db, userId, orgId, permission)` — loads memberships for the user in the org, resolves role→permissions via the `rolePermissions` and `permissions` collections, checks if the required permission exists. Superadmin bypasses all checks. Returns `MembershipDoc` or a 403 `Response`
- `requireSuperadmin(db, userId)` — checks if user holds a superadmin-role membership (no org scope). Returns `MembershipDoc` or 403 `Response`
- Accepts both `string` and `ObjectId` for user/org IDs
- Exports `MembershipDoc` interface

**`src/lib/middleware/tenant-context.ts`** — Tenant context resolver:
- `resolveTenantContext(db, params, session)` — extracts `orgId` from URL params, validates it's a valid ObjectId, confirms the org exists in the DB, verifies the user has at least one membership in the org (or is superadmin). Returns `ObjectId` or an error `Response` (400/404/403)

**`src/lib/middleware/rate-limiter.ts`** — In-memory rate limiter:
- `checkRateLimit(orgId, userId, options?)` — enforces per-org and per-user request limits with a sliding window. Returns `null` (OK) or 429 `Response`
- `resetRateLimits()` — clears all counters (useful for testing)
- Configurable via `RateLimitOptions` (windowMs, maxRequestsPerOrg, maxRequestsPerUser)

**`src/lib/middleware/audit.ts`** — Audit middleware:
- `logAudit(db, entry)` — thin wrapper around `AuditLogRepository.log()`, accepts the standard `CreateAuditLogInput` shape

**`src/lib/middleware/index.ts`** — Barrel export re-exporting all middleware functions and types

### Composable Usage Pattern

All middleware functions return either a success value or a `Response` object, enabling clean composition in route handlers:

```typescript
const session = await requireAuth(request);
if (session instanceof Response) return session;

const orgId = await resolveTenantContext(db, params, session);
if (orgId instanceof Response) return orgId;

const membership = await requirePermission(db, session.user.id, orgId, "team.create");
if (membership instanceof Response) return membership;

const rateLimited = checkRateLimit(orgId.toString(), session.user.id);
if (rateLimited) return rateLimited;
```

### Test Results

**31 tests**, all passing — covering all 4 verification scenarios plus comprehensive edge cases:
- `requireAuth` with valid session → returns session
- `requireAuth` without headers → returns 401
- `requirePermission` with superadmin → passes for any permission
- `requirePermission` with org_member → passes for `model.browse`, fails for `team.create`
- Plus: tenant context validation, rate limiter windowing, audit log insertion, string/ObjectId coercion, org+team permission union, and more

