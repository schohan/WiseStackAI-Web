# Module: API Key -- Implementation Status

## Overview

Manages API key lifecycle — creation, hash-based storage, permission scoping, expiry, and revocation — for programmatic access to the platform. Organization-level keys are fully functional; system-level (admin) keys and several design invariants are not implemented.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Schema** — `ApiKeyDocument` with `_id`, `organizationId`, `prefix`, `hashedKey`, `label`, `scope`, `permissions`, `createdBy`, `revokedBy`, `revokedAt`, `expiresAt`, `lastUsedAt`, `status`, `createdAt`; `CreateApiKeyInput`, `CreateApiKeyResult`; error classes (`ApiKeyNotFoundError`, `ApiKeyAlreadyRevokedError`, `ApiKeyExpiredError`, `ApiKeyInvalidError`)
- **Key generation** — Cryptographically secure random key (`wsk_` prefix + 32 hex chars); SHA-256 hash stored; prefix (first 8 chars) stored for identification
- **Repository** — `ApiKeyRepository`: `findByOrg`, `findById`, `findByIdWithoutHash`, `findByHashedKey`, `create`, `revoke`, `updateLastUsed`; `ApiKeyAuthRepository` for auth middleware (unscoped lookup by hash)
- **Service** — `createApiKey`, `revokeApiKey`, `validateApiKey`, `listApiKeys`, `getApiKey`; audit logging for `apikey.create` and `apikey.revoke`
- **Org API routes** — GET list, POST create, GET metadata, DELETE revoke at `/api/orgs/:orgId/api-keys`
- **Auth integration** — Bearer token API key auth in `apps/control-plane/src/lib/middleware/auth.ts`; `authenticateWithApiKey` hashes key, looks up by hash, checks status/expiry, updates `lastUsedAt`; `requireAuth`/`optionalAuth` fall back to API key when session absent; `isApiKeyAuth` type guard
- **Invariants implemented** — Full key returned once at creation; only hash stored; prefix stored; scope `system`|`organization`; optional `expiresAt`; expired keys deactivated on validation; `lastUsedAt` updated on auth; `revokedBy`/`revokedAt` on revoke

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/orgs/:orgId/api-keys` | Yes | apikey.create | List API keys for the org (prefix and metadata only, never the key) |
| POST | `/api/orgs/:orgId/api-keys` | Yes | apikey.create | Create a new API key (returns full key once, stores only hash) |
| GET | `/api/orgs/:orgId/api-keys/:keyId` | Yes | apikey.create | Get API key metadata |
| DELETE | `/api/orgs/:orgId/api-keys/:keyId` | Yes | apikey.revoke | Revoke an API key |

*Note: GET list and GET metadata use `apikey.create` for permission check; design spec does not define a separate `apikey.read` or `apikey.list` permission.*

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/modules/api-key/api-key.schema.ts` | 78 | Interfaces for ApiKey document, CreateApiKeyInput/Result, error classes |
| `apps/control-plane/src/lib/modules/api-key/api-key.repository.ts` | 125 | Data access for apiKeys collection; ApiKeyRepository (org-scoped), ApiKeyAuthRepository (auth lookups) |
| `apps/control-plane/src/lib/modules/api-key/api-key.service.ts` | 160 | Key generation, hashing, validation, revocation; audit integration |
| `apps/control-plane/src/pages/api/orgs/[orgId]/api-keys/index.ts` | 150 | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/api-keys/[keyId].ts` | 123 | GET metadata, DELETE revoke |
| `apps/control-plane/src/lib/middleware/auth.ts` | (partial) | Bearer API key auth; `authenticateWithApiKey`, `extractBearerToken`, `isApiKeyAuth` |

*Note: Design spec references `apps/control-plane/src/lib/middleware/api-key-auth.ts`; implementation uses `auth.ts` with API key logic inline.*

## Supported Workflows

- **SYS-11: Provision API Keys** — Org Admin can create, list, view metadata, and revoke organization-scoped API keys. Full key returned once at creation. Audit logs creation and revocation.
- **UC-3.8: Configure Integration Channels** — API keys enable programmatic access for CI/CD and external integrations; integration channel configuration (Slack, Jira, webhooks) is handled by other modules (Notification, Webhook).

## Gaps: Design vs Implementation

1. **Admin API routes** — Design specifies `GET /api/admin/api-keys` and `POST /api/admin/api-keys` for system-level API keys (superadmin only). Not implemented; no admin API key routes exist.
2. **Permission subset validation** — Closed. `ApiKeyService.createApiKey` rejects any permission the creator does not currently hold (`ApiKeyPermissionEscalationError`). The org create route returns 403 `PERMISSION_ESCALATION`.
3. **enableApiAccess feature flag** — Machine calls check the flag. A bound API key is rejected with 403 `API_ACCESS_DISABLED` when `featureFlags.enableApiAccess` is not true (free plan). Key creation itself does not consult the flag.
4. **Revoke reason** — Design: "Revoked keys include `revokedBy`, `revokedAt`, and optionally a reason." Schema and repository support `revokedBy` and `revokedAt` but not `revokeReason`; DELETE endpoint does not accept a reason body.
5. **Separate api-key-auth middleware** — Design lists `apps/control-plane/src/lib/middleware/api-key-auth.ts`. Implementation uses `auth.ts` with API key logic inline; no standalone middleware file.
6. **Scope enforcement** — The org create route rejects `scope: "system"` with 403 `SYSTEM_SCOPE_FORBIDDEN`. Admin routes that would create system-scoped keys are still not implemented (gap 1).

## Integration Points

- **Auth middleware** — `apps/control-plane/src/lib/middleware/auth.ts` imports `ApiKeyAuthRepository`, `API_KEY_PREFIX`, `ApiKeyDocument`; `requireAuth`/`optionalAuth` fall back to Bearer API key when session absent; `isApiKeyAuth` for downstream permission checks.
- **RBAC** — API keys carry `permissions`. Cookie sessions still use the role check only. A bound API-key session must also match the key's org, carry the permission on the key, and belong to an org with `enableApiAccess`. Key creation rejects permissions the creator does not hold.
- **Audit module** — `ApiKeyService` writes `apikey.create` and `apikey.revoke`. Each allowed machine call writes `apikey.use` with the key id. The raw `wsk_` token and the prefix are not stored.
- **System config / Billing** — `enableApiAccess` in `organization.schema.ts` is checked on machine calls. Free-plan orgs are rejected. Paid-plan defaults turn the flag on.

## Enhancement Context

- **Prefix length** — Implementation uses `rawKey.slice(0, 8)`; design says "first 8 characters." With `wsk_` (4 chars) + 4 hex = 8; correct.
- **validateApiKey** — Service has `validateApiKey` but auth middleware reimplements lookup (hash, findByHashedKey, status/expiry check, updateLastUsed) rather than calling the service; slight duplication.
- **ApiKeyAuthRepository** — Standalone repo for auth; not org-scoped; used when caller only has raw key. `ApiKeyRepository.findByHashedKey` exists but is org-scoped by constructor; auth needs global lookup.
- **Status transition** — On expiry check, service updates `status` to `expired` in DB before throwing; auth middleware does not perform this update (it only checks `keyDoc.expiresAt` and returns null).
- **MongoDB index** — Design (SYS-2) specifies `apiKeys.hashedKey` unique index; implementation assumes it exists via migration/seed.
