# Phase 2 tenant lifecycle details
_Exported on 2/22/2026 at 01:24:22 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (430-508) 

---

**Cursor**

I'll start by gathering the context files referenced in the task to understand the full requirements before planning the implementation.

Now let me check one more thing - the RBAC permissions to see if `system.configure` is already defined, and the seed runner pattern.

I now have complete context. Let me implement the System Config module.

Now creating the seed script and API routes.

Now registering the seed in the runner and creating the API routes.

All files are clean with no linter errors. Here's a summary of what was built:

---

### Task 2.6 — System Config Module (Complete)

**6 files created, 1 file updated:**

**1. Schema** — `src/lib/modules/system-config/system-config.schema.ts`
- `SystemConfigDocument` interface with `key`, `value`, `valueType`, `scope`, `scopeId`, `description`, `updatedBy`, `updatedAt`
- `DEFAULT_FEATURE_FLAGS` per tier (free / team / platform / enterprise) matching the SYS-9 table exactly
- `PLATFORM_DEFAULTS` for evaluation timeout, max concurrent evaluations, golden dataset size, rate limits, maintenance window
- `ConfigNotFoundError` and `ConfigValidationError` error classes

**2. Repository** — `src/lib/modules/system-config/system-config.repository.ts`
- `findAll(scope?)`, `findByKey(key, scope?, scopeId?)`, `findAllByKey(key)`
- `upsert(...)` returns `{ before, after }` for audit logging
- `getFeatureFlags(plan)` queries tier-scoped `enable*` entries
- `delete(key, scope, scopeId?)` for config removal

**3. Service** — `src/lib/modules/system-config/system-config.service.ts`
- `getConfig(key, scope?, scopeId?)` — direct lookup
- `getConfigForOrg(key, orgId)` — resolves with fallback chain: org → tier → global
- `setConfig(input, ctx)` — validates value type, upserts, writes audit log
- `getFeatureFlagsForOrg(orgId)` — loads org plan, merges tier defaults with tier overrides and org overrides
- `isFeatureEnabled(orgId, featureKey)` — convenience boolean check

**4. Seed** — `src/lib/db/seeds/003-system-config.ts`
- Seeds all 14 feature flags × 4 tiers = 56 tier-scoped entries
- Seeds 5 global platform defaults
- Idempotent — skips entries that already exist
- Registered in `src/lib/db/run-seeds.ts` as version 3

**5. API Routes** — `src/pages/api/admin/config/`
- `index.ts` — `GET` (list all, optional `?scope=` filter) + `POST` (create/set config) — superadmin only
- `[key].ts` — `GET` (by key, optional `?scope=&scopeId=`) + `PUT` (update) — superadmin only
- Full input validation, typed error responses, audit logging on all mutations

