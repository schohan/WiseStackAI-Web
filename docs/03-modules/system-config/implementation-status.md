# Module: System Config — Implementation Status

## Overview

The System Config module manages platform-wide feature flags, rate limits, default settings, and maintenance windows. It implements SYS-9 (Configure System Settings & Feature Flags) from the system use cases. Configuration entries use a `scope` field (`global`, `tier`, or `org`) with scope precedence: org → tier → global. The module provides CRUD APIs for superadmins and supports tier-based feature flag defaults seeded per SYS-9.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Schema & document structure** — `SystemConfigDocument` with `_id`, `key`, `value`, `valueType`, `scope`, `scopeId`, `description`, `updatedBy`, `updatedAt`; matches design spec
- **Value types** — `string`, `number`, `boolean`, `json` with validation in service
- **Scope resolution** — `getConfig` and `getConfigForOrg` resolve org → tier → global; `getByKey` returns exact match for scope/scopeId
- **Feature flags** — `FEATURE_FLAG_KEYS` (17 flags). `DEFAULT_FEATURE_FLAGS` turns every flag on for every plan except `enableDriftMonitoring`, the only release flag (off until a superadmin opens it). Seed 025 moves existing databases to these defaults.
- **Platform defaults** — `PLATFORM_DEFAULTS` (benchmarkTimeoutMs, maxConcurrentBenchmarksPerOrg, maxGoldenDatasetSizeMb, apiRateLimitPerMinute, maintenanceWindowCron)
- **Repository** — `findAll`, `findByKey`, `findAllByKey`, `upsert`, `getFeatureFlags`, `delete` (delete exists in repo but not exposed via API)
- **Service** — `getConfig`, `getConfigForOrg`, `setConfig`, `getFeatureFlagsForOrg`, `isFeatureEnabled`, `listAll`, `getByKey`; value validation; audit logging on setConfig
- **Admin API** — GET list (with scope filter), POST create, GET by key (with scope/scopeId), PUT update; superadmin-only; `system.config_update` audit entries
- **Seed** — `seed003SystemConfig` seeds feature flags per tier and platform defaults; idempotent (skips existing)

## API Endpoints (Implemented)

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| GET | `/api/admin/config` | Yes | superadmin | List all config entries (optional `?scope=global|tier|org`) |
| POST | `/api/admin/config` | Yes | superadmin | Create config entry (key, value, valueType, scope, scopeId, description) |
| GET | `/api/admin/config/:key` | Yes | superadmin | Get config by key (optional `?scope`, `?scopeId`) |
| PUT | `/api/admin/config/:key` | Yes | superadmin | Update config entry |

## Code Structure

| File | Purpose |
|------|---------|
| `apps/control-plane/src/lib/modules/system-config/system-config.schema.ts` | SystemConfigDocument, ConfigValueType, ConfigScope, UpsertConfigInput, FEATURE_FLAG_KEYS, DEFAULT_FEATURE_FLAGS, PLATFORM_DEFAULTS, ConfigNotFoundError, ConfigValidationError |
| `apps/control-plane/src/lib/modules/system-config/system-config.repository.ts` | findAll, findByKey, findAllByKey, upsert, getFeatureFlags, delete |
| `apps/control-plane/src/lib/modules/system-config/system-config.service.ts` | getConfig, getConfigForOrg, setConfig, getFeatureFlagsForOrg, isFeatureEnabled, listAll, getByKey; audit on setConfig |
| `apps/control-plane/src/pages/api/admin/config/index.ts` | GET list, POST create |
| `apps/control-plane/src/pages/api/admin/config/[key].ts` | GET by key, PUT update |
| `apps/control-plane/src/lib/db/seeds/003-system-config.ts` | Seeds feature flags per tier + platform defaults |

## Supported Workflows

| User Flow | Status | Notes |
|-----------|--------|-------|
| **SYS-9: Configure System Settings & Feature Flags** | Partially supported | Superadmin can list, create, update config via admin API; no DELETE; no flags convenience endpoints |
| **Platform defaults** | Supported | Seeded via 003-system-config; benchmarkTimeoutMs, maxConcurrentBenchmarksPerOrg, etc. |
| **Feature flags per tier** | Supported | Seeded per tier; service resolves org → tier → global; `getFeatureFlagsForOrg`, `isFeatureEnabled` available for programmatic use |
| **Audit on config changes** | Supported | `system.config_update` logged with before/after on setConfig |

## Gaps: Design vs Implementation

From `module-context.md` and design spec:

| Design Spec | Implementation | Gap |
|-------------|-----------------|-----|
| DELETE `/api/admin/config/:key` | — | Not implemented. Repository has `delete` method; service has no `deleteConfig`; API route has no DELETE handler. |
| GET `/api/admin/config/flags` | — | Not implemented. Convenience endpoint to get all feature flags (admin view) does not exist. |
| GET `/api/config/flags` | — | Not implemented. Public endpoint for frontend to get feature flags for current org context (authenticated users, org-scoped) does not exist. `getFeatureFlagsForOrg` exists in service but is not exposed via API. |
| Cache (Redis/in-memory) | — | Not implemented. Design lists "Caches config values for fast runtime lookups"; no caching layer in service or repository. |
| `system.configure` permission | `requireSuperadmin` | Design says "superadmin-only"; implementation uses `requireSuperadmin` (membership check), not explicit `system.configure` permission. Functionally equivalent. |
| GET by key without scope/scopeId | Returns single match via `findOne` | When multiple entries exist for same key (e.g. feature flags per tier), `findByKey(key)` returns one arbitrary document. Design does not specify; may want to require scope or return all. |

### SYS-9 Use Case Gaps

From `docs/00-product/system-use-cases.md` SYS-9:

| SYS-9 Requirement | Implementation | Gap |
|-------------------|-----------------|-----|
| "Superadmin navigates to system configuration" | API only; no UI | No admin UI for system config; APIs are callable. |
| "Configures platform defaults" | Seeded + API | Defaults seeded; can override via POST/PUT. |
| "Configures feature flags per tier" | Seeded + API | Tier flags seeded; can override via POST/PUT with scope=tier, scopeId=plan. |
| "Changes take effect immediately" | No cache | Changes are immediate (no cache to invalidate). |
| "Logs all changes to auditLogs" | Supported | `system.config_update` on setConfig. |

## Integration Points

| Module | Integration |
|--------|-------------|
| **Audit** | `createAuditEntry` + `AuditLogRepository.log` on `setConfig`; action `system.config_update` |
| **Organization** | `getConfigForOrg`, `getFeatureFlagsForOrg` read org.plan for tier resolution |
| **Admin** | Admin config routes use `SystemConfigService`; `requireAuth` + `requireSuperadmin` |
| **Migration/Seeds** | `seed003SystemConfig` seeds systemConfig collection; uses DEFAULT_FEATURE_FLAGS, PLATFORM_DEFAULTS |
| **Billing** | `004-billing-tiers` seed imports BILLING_TIERS from system-config schema |

## Enhancement Context

- **DELETE support**: Repository and service could expose `deleteConfig(key, scope, scopeId)` with audit; API route would add DELETE handler.
- **Flags endpoints**: `GET /api/admin/config/flags` could return all tier/org overrides; `GET /api/config/flags` could use session org context and return `getFeatureFlagsForOrg(orgId)` for frontend feature gating.
- **Caching**: For high-traffic config lookups, add Redis or in-memory cache with invalidation on setConfig/deleteConfig.
- **GET by key ambiguity**: When key has multiple scopes (e.g. `enablePresets` per tier), consider requiring scope/scopeId for GET, or returning all matches.
- **Preset/dataset limits**: Design mentions "enablePresets (limit 3)" and "enableThreeTierRecommendations (limit 5/mo)" — these are tier limits enforced by billing/usage, not by system-config; system-config holds the boolean flags only.
