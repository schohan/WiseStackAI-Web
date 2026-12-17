# Module: System Config

## Purpose

Platform-wide settings and feature flags, stored as key/value rows in one collection and edited by
superadmins.

## What it does

- Stores config rows with a scope: `global`, `tier` (scopeId = plan id) or `org` (scopeId = org id).
- Resolves a key for an org: org row, then tier row, then global row (`getConfigForOrg`).
- Resolves the 17 feature flags for an org (`resolveFeatureFlagsForOrg`, `isFeatureEnabled`).
- Validates values by type (`string`, `number`, `boolean`, `json`) and audits every write and delete
  as `system.config_update`.

Reads go straight to MongoDB; there is no cache, so a change applies on the next request.

## Feature flags

Every flag is on for every plan except `enableDriftMonitoring`, the one release flag
(`RELEASE_FEATURE_FLAG_KEYS`), which stays off until a superadmin opens it in **Admin → Features**
for selected tenants or for all. Plans differ by limits and credits, not by features.

Resolution (`resolveFeatureFlag` in `lib/modules/system-config/system-config.schema.ts`):

1. Org row (a superadmin's per-tenant force on/off) wins.
2. Else a global release row applies: `off`, `selected` (listed tenant ids) or `all`.
3. Else release flags are off; plan flags take the tier row, then the plan default.

The generated [permission and flag inventory](rbac/permission-and-flag-inventory.md) lists the
effective defaults. Seed `lib/db/seeds/025-features-on-by-default.ts` moved older databases to these
defaults, keeping tier rows a superadmin had changed and every per-tenant override.

## Access

Superadmin only (`requireSuperadmin`). Product code reads flags and config through
`SystemConfigService`; there is no member-facing flags endpoint.

## Data

`systemConfig` (`SystemConfigDocument`):

```
{ _id, key, value, valueType: "string" | "number" | "boolean" | "json",
  scope: "global" | "tier" | "org", scopeId?, description, updatedBy, updatedAt }
```

Seed `lib/db/seeds/003-system-config.ts` writes tier flag rows and the `PLATFORM_DEFAULTS`
(`benchmarkTimeoutMs`, `maxConcurrentBenchmarksPerOrg`, `maxGoldenDatasetSizeMb`,
`apiRateLimitPerMinute`, `maintenanceWindowCron`). Other modules keep their own global keys here,
for example the model scoring profile and registry discovery config.

## Routes

Folders: `pages/api/admin/config/`, `pages/api/admin/features/`. All superadmin.

| Method | Route | Purpose |
| --- | --- | --- |
| GET, POST | `/api/admin/config` | List rows (`?scope=`), create a row |
| GET, PUT, DELETE | `/api/admin/config/[key]` | Read (`?scope=&scopeId=`), update, delete (scope required; scopeId for tier and org) |
| GET, PUT | `/api/admin/features` | List flags with release state; set a release mode and tenant list |

Per-tenant flag overrides are set through `PUT /api/admin/organizations/[orgId]/operational`
(`lib/modules/admin/admin-operational.service.ts`), which writes or deletes `org` rows.

## Code map

| File | Role |
| --- | --- |
| `lib/modules/system-config/system-config.schema.ts` | Document, flag keys and labels, release flags, `resolveFeatureFlag`, `PLATFORM_DEFAULTS` |
| `lib/modules/system-config/system-config.repository.ts` | `systemConfig` data access |
| `lib/modules/system-config/system-config.service.ts` | Scope resolution, flag resolution, set/delete with audit |
| `lib/modules/admin/feature-release.service.ts` | Release modes behind `/api/admin/features` |
| `pages/app/admin/features.astro` | Admin → Features page |

## Not built

- Use of most `PLATFORM_DEFAULTS` rows: they are seeded, and `maintenanceWindowCron` can be
  overridden per org in the admin operational view, but nothing reads it at runtime. Only
  `apiRateLimitPerMinute` is enforced (API-key requests; see
  [runbook 20](../runbooks/20-api-keys-and-rate-limit.md)).
- `GET /api/admin/config/[key]` without a scope returns one arbitrary row when the key has several.
