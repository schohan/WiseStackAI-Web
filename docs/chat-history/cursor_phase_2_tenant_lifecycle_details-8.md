# Phase 2 tenant lifecycle details
_Exported on 2/22/2026 at 01:40:24 EST from Cursor (2.4.27)_

---

**User**

@phase-2-tenant-lifecycle.md (599-675) 

---

**Cursor**

I'll implement the API Key module (Task 2.8). Let me start by reading all the context files and understanding the existing patterns.

Now let me read the specific files I need for exact patterns and the module context document.

Now let me read an existing API route for the exact pattern, and the audit module.

Now let me check the audit schema for AuditAction type, and a [keyId]-style route for the DELETE pattern.

Let me check the RBAC permissions schema to understand the permission key type.

I have a thorough understanding of the codebase patterns. Let me implement the API Key module now.

Now let me update the auth middleware to support API key fallback authentication.

Now update the middleware index to export the new types.

Now let me verify all files with lint checks.

Let me also run the TypeScript compiler to verify there are no type errors.

All 7 errors are pre-existing in the test file (`src/test/modules/audit/audit.test.ts`) — none are related to my changes. The API Key module compiles cleanly.

All done. Here's a summary of what was implemented for **Task 2.8 — API Key Module (SYS-11)**:

---

### Files Created

**1. `src/lib/modules/api-key/api-key.schema.ts`** — Types, constants, error classes
- `ApiKeyDocument` interface with all fields (prefix, hashedKey, label, scope, permissions, status, etc.)
- `CreateApiKeyInput` and `CreateApiKeyResult` input/output types
- Constants: `API_KEY_PREFIX = "wsk_"`, `API_KEY_RANDOM_BYTES = 16` (→ 32 hex chars)
- Error classes: `ApiKeyNotFoundError`, `ApiKeyAlreadyRevokedError`, `ApiKeyExpiredError`, `ApiKeyInvalidError`

**2. `src/lib/modules/api-key/api-key.repository.ts`** — Data access layer
- `ApiKeyRepository` (org-scoped): `findByOrg()`, `findById()`, `findByIdWithoutHash()`, `findByHashedKey()`, `create()`, `revoke()`, `updateLastUsed()`
- `ApiKeyAuthRepository` (global): for auth middleware lookups — `findByHashedKey()` and `updateLastUsed()`

**3. `src/lib/modules/api-key/api-key.service.ts`** — Business logic
- `createApiKey()` — generates `wsk_` + 32 hex chars, stores only the SHA-256 hash and prefix, returns the full key exactly once, audit logs
- `revokeApiKey()` — revokes with revokedBy/revokedAt, audit logs
- `validateApiKey()` — hashes the raw key, looks up by hash, checks status/expiry, auto-expires if past `expiresAt`, updates `lastUsedAt`
- `listApiKeys()` / `getApiKey()` — returns keys without hash values

**4. `src/pages/api/orgs/[orgId]/api-keys/index.ts`** — GET (list) + POST (create)

**5. `src/pages/api/orgs/[orgId]/api-keys/[keyId].ts`** — GET (metadata) + DELETE (revoke)

### Files Modified

**6. `src/lib/middleware/auth.ts`** — Updated `requireAuth` and `optionalAuth` to:
- First attempt session-based auth
- If session auth fails, check for `Bearer` token in Authorization header
- If the token starts with `wsk_`, authenticate via API key (SHA-256 hash lookup)
- Construct an `ApiKeyAuthSession` with the key's permissions and org context
- Added `isApiKeyAuth()` type guard for downstream permission checks

**7. `src/lib/middleware/index.ts`** — Exports `isApiKeyAuth` and `ApiKeyAuthSession`

### Key Design Decisions
- The full key is **never stored** — only the SHA-256 hash
- Key format: `wsk_` + 32 random hex characters (16 bytes)
- Hashed key values are **redacted in audit logs** as `[REDACTED]`
- Hash values are **projected out** in list/get queries via MongoDB `projection`
- Auth middleware creates a session-compatible object so existing `requirePermission`/`resolveTenantContext` middleware works seamlessly with API key auth

