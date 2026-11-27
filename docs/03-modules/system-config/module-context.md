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
- Feature flags control tier-appropriate access. Default flags are seeded per tier (SYS-9).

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

## Default Feature Flags by Tier

| Feature Flag | Free | Team | Platform | Enterprise |
| --- | :---: | :---: | :---: | :---: |
| `enableModelRegistry` | Yes | Yes | Yes | Yes |
| `enablePresets` | Yes (limit 3) | Yes | Yes | Yes |
| `enableGoldenDatasets` | No | Yes | Yes | Yes |
| `enableCustomEvaluation` | No | Yes | Yes | Yes |
| `enableThreeTierRecommendations` | Yes (limit 5/mo) | Yes | Yes | Yes |
| `enableTcoDashboard` | No | No | Yes | Yes |
| `enableCostGuardrails` | No | No | Yes | Yes |
| `enableDriftMonitoring` | No | No | Yes | Yes |
| `enableCompliancePolicies` | No | No | No | Yes |
| `enableComplianceDashboard` | No | No | No | Yes |
| `enableAuditExport` | No | No | No | Yes |
| `enableSsoSaml` | No | No | No | Yes |
| `enableCustomRoles` | No | No | No | Yes |
| `enableApiAccess` | No | Yes | Yes | Yes |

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
