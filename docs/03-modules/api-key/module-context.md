# Module: API Key

## Responsibility

Manages API key lifecycle — creation, hash-based storage, permission scoping, expiry, and revocation — for programmatic access to the platform.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/api-keys` | List API keys for the org (prefix and metadata only, never the key) |
| POST | `/api/orgs/:orgId/api-keys` | Create a new API key (returns full key once, stores only hash) |
| GET | `/api/orgs/:orgId/api-keys/:keyId` | Get API key metadata |
| DELETE | `/api/orgs/:orgId/api-keys/:keyId` | Revoke an API key |
| GET | `/api/admin/api-keys` | Admin: list system-level API keys |
| POST | `/api/admin/api-keys` | Admin: create system-level API key |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `apiKeys` | Read/Write | API key records (hashed keys, metadata, permissions) |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Auth middleware | API key validation as an alternative to session-based auth |
| RBAC module | API keys carry a permission subset — RBAC checks these permissions |
| Audit module | Logs key creation, usage, and revocation |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `apikey.create` | Create a new API key |
| `apikey.revoke` | Revoke an existing API key |

## Invariants

- The full API key is returned exactly once at creation time — it cannot be retrieved again.
- Only the hashed key is stored in the database (cryptographic hash, not reversible).
- The key prefix (first 8 characters) is stored for identification purposes.
- API keys have a `scope`: `system` (superadmin only) or `organization` (org admin).
- API key permissions are a subset of the creating user's own permissions — cannot escalate.
- Keys can have an optional `expiresAt` date. Expired keys are automatically deactivated.
- Revoked keys include `revokedBy`, `revokedAt`, and optionally a reason.
- `lastUsedAt` is updated on each successful authentication with the key.
- API access requires the `enableApiAccess` feature flag (not available on Free tier).

## Document Structure

```
{
  _id, organizationId,
  prefix, hashedKey,
  label, scope: "system" | "organization",
  permissions: [],
  createdBy, revokedBy, revokedAt,
  expiresAt,
  lastUsedAt,
  status: "active" | "revoked" | "expired",
  createdAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/api-key/api-key.schema.ts` | Interfaces for ApiKey document |
| `apps/control-plane/src/lib/modules/api-key/api-key.repository.ts` | Data access for apiKeys collection |
| `apps/control-plane/src/lib/modules/api-key/api-key.service.ts` | Key generation, hashing, validation, revocation |
| `apps/control-plane/src/lib/middleware/api-key-auth.ts` | Middleware that authenticates requests via API key header |
| `apps/control-plane/src/pages/api/orgs/[orgId]/api-keys/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/orgs/[orgId]/api-keys/[keyId].ts` | GET metadata, DELETE revoke |

## System Use Cases

- **SYS-11:** Provision API Keys
- **UC-3.8:** Configure Integration Channels
