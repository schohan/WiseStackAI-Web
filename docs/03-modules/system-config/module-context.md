# Module: System Config

## Responsibility

Manages platform-wide feature flags, rate limits, default settings, and maintenance windows.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/config` | List all system configuration entries |
| GET | `/api/admin/config/:key` | Get a specific configuration value |
| PUT | `/api/admin/config/:key` | Update a configuration value |
| POST | `/api/admin/config` | Create a new configuration entry |
| DELETE | `/api/admin/config/:key` | Remove a configuration entry |
| GET | `/api/admin/config/flags` | Get all feature flags (convenience endpoint) |
| GET | `/api/config/flags` | Get feature flags for the current org context (used by frontend) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `systemConfig` | Read/Write | Feature flags, rate limits, defaults |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Cache (Redis/in-memory) | Caches config values for fast runtime lookups |
| Audit module | Logs all configuration changes |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `system.configure` | All config mutations (superadmin-only) |

The `GET /api/config/flags` endpoint is available to all authenticated users — it returns only the flags applicable to their org's tier.

## Invariants

- Configuration entries have a `scope` field: `global`, `tier`, or `org`. The most specific scope wins.
- Changes take effect immediately (or on next request cycle after cache invalidation).
- All configuration changes are recorded in the audit log.
- Every feature is on for every plan except drift monitoring, which is a release flag (see below). Credits, not flags, gate paid actions.

## Document Structure

```
{
  _id, key, value, valueType,
  scope: "global" | "tier" | "org",
  scopeId,
  description,
  updatedBy, updatedAt
}
```

## Default Feature Flags

Every plan gets every feature by default. Plans differ by limits (projects, seats, storage) and included credits. A run that costs credits is refused when the balance is short, and any billing manager can buy credits or upgrade, so features do not need plan gates.

| Kind | Flags | Default |
| --- | --- | --- |
| Plan flag | Every flag except `enableDriftMonitoring` | On for Free, Starter, Growth, Business and Enterprise |
| Release flag | `enableDriftMonitoring` | Off for every tenant until a superadmin opens it in **Admin → Features** (selected tenants or all) |

Resolution order: org override → global release row → (release flags stop here: off) → tier row → plan default. Source: `DEFAULT_FEATURE_FLAGS` in `organization.schema.ts`, `RELEASE_FEATURE_FLAG_KEYS` in `system-config.schema.ts`. The generated [permission and flag inventory](../rbac/permission-and-flag-inventory.md) lists the effective defaults.

Seed 025 (`025-features-on-by-default.ts`) moves existing databases to these defaults: it rewrites tier rows that earlier seeds wrote (actor `000…0`), keeps tier rows a superadmin changed, and removes the old global rollout rows for Quick Compare and Benchmarks. Per-tenant overrides are kept.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/system-config/system-config.schema.ts` | Interfaces for SystemConfig document |
| `apps/control-plane/src/lib/modules/system-config/system-config.repository.ts` | Data access for systemConfig collection |
| `apps/control-plane/src/lib/modules/system-config/system-config.service.ts` | Config resolution logic (scope precedence), caching |
| `apps/control-plane/src/pages/api/admin/config/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/admin/config/[key].ts` | GET by key, PUT update, DELETE |
| `apps/control-plane/src/pages/api/config/flags.ts` | Public feature flags for current org |

## System Use Cases

- **SYS-9:** Configure System Settings & Feature Flags
