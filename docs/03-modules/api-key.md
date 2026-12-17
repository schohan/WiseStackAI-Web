# Module: API Key

## Purpose

Org-scoped API keys for machine clients: scripts, CI, the MCP endpoint and agents.

## What it does

- Creates a key `wsk_` + 32 hex characters. The full key is returned once. Only its SHA-256 hash and an 8-character prefix are stored.
- A key has a label, a list of permissions, an optional `expiresAt`, and a status (`active`, `revoked`, `expired`). Revoke sets `revokedBy` and `revokedAt`.
- Creation rejects any permission the creator does not hold (403 `PERMISSION_ESCALATION`) and rejects `scope: "system"` (403 `SYSTEM_SCOPE_FORBIDDEN`).
- Writes `apikey.create` and `apikey.revoke` audit entries. Every allowed machine call writes `apikey.use` with the key id and permission (never the token).
- UI: **Settings → Integrations** (`pages/app/settings/integrations.astro`, `components/integrations/IntegrationSettings.svelte`).

## Access

Managing keys:

- List and get: `apikey.create` or `apikey.revoke` (`requireAnyPermission`). Create: `apikey.create`. Revoke: `apikey.revoke`.
- All four routes also return 403 `FEATURE_DISABLED` when the org's `enableApiAccess` flag is off. The flag is on for every plan, so in practice this only bites when a superadmin turns it off for an org.

Using a key (`Authorization: Bearer wsk_...`):

1. `lib/middleware/auth.ts`: `requireAuth` tries the cookie session first, then the bearer token. It hashes the token, looks up an `active`, unexpired key, rejects suspended orgs, updates `lastUsedAt`, and returns a session for the key's creator, with an `apiKey` block (id, org, permissions, scope).
2. `lib/middleware/api-key-access.ts`: `assertApiKeyGrant` checks the request's org matches the key's org (`ORG_MISMATCH`), the org has `enableApiAccess` as `SystemConfigService` resolves it, so a superadmin override applies (`API_ACCESS_DISABLED`), and the key carries the permission (`KEY_PERMISSION_DENIED`). `assertApiAccessEnabled` checks the flag only; the MCP route (`pages/api/mcp.ts`) and A2A tasks (`lib/a2a/tasks.ts`) use it.
3. `lib/middleware/rbac.ts`: `requirePermission` and `requireMachineAccess` run the grant check, then the creator's current role, then write `apikey.use`. So a key never exceeds what its creator can do today.

`requireAnyPermission` does not run the key grant check; routes that use it see only the creator's role.

## Data

`apiKeys`: `organizationId`, `prefix`, `hashedKey`, `label`, `scope`, `permissions`, `createdBy`, `revokedBy`, `revokedAt`, `expiresAt`, `lastUsedAt`, `status`, `createdAt`.

## Routes

Folder: `pages/api/orgs/[orgId]/api-keys/`.

| Method | Route | Permission |
| --- | --- | --- |
| GET | `/api/orgs/[orgId]/api-keys` | `apikey.create` or `apikey.revoke` |
| POST | `/api/orgs/[orgId]/api-keys` | `apikey.create` |
| GET | `/api/orgs/[orgId]/api-keys/[keyId]` | `apikey.create` or `apikey.revoke` |
| DELETE | `/api/orgs/[orgId]/api-keys/[keyId]` | `apikey.revoke` |

Which product operations a key can call is listed in `lib/agent-access/catalog.ts`; see [external agent access](../02-architecture/06-external-agent-access.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/modules/api-key/api-key.service.ts` | Generate, hash, create, revoke, list |
| `lib/modules/api-key/api-key.repository.ts` | `ApiKeyRepository` (org-scoped), `ApiKeyAuthRepository` (lookup by hash) |
| `lib/modules/api-key/api-key.schema.ts` | Document type, `API_KEY_PREFIX`, errors |
| `lib/middleware/auth.ts` | Bearer token auth |
| `lib/modules/api-key/api-rate-limit.ts` | Per-org request count per minute, 429 and `X-RateLimit-*` headers |
| `lib/middleware/api-key-access.ts` | Org binding, flag and key-permission checks, `apikey.use` audit |
| `lib/middleware/rbac.ts` | `requirePermission`, `requireMachineAccess` |

## Not built

- System-scoped (superadmin) keys and `/api/admin/api-keys`.
- A revoke reason.
- Per-key rate limits. The limit is per org (`apiRateLimitPerMinute`, all keys together; `lib/modules/api-key/api-rate-limit.ts`, see [runbook 20](../runbooks/20-api-keys-and-rate-limit.md)).
