# Module: RBAC — Implementation Status

## Overview

RBAC evaluates permissions for every authenticated request by resolving user memberships and role-permission mappings. It has no public routes; it is internal middleware and permission resolution logic used by route handlers.

## Implementation Status: Partially Implemented

## Implemented Capabilities

- **Schema**: Full `PermissionDocument`, `RoleDocument`, `RolePermissionDocument`; `PERMISSION_KEYS` (all 36 permissions from design); `PERMISSION_DEFINITIONS`; `ROLE_DEFINITIONS` for all 6 system roles (superadmin, org_admin, org_member, team_admin, team_member, viewer); `RoleName` and `PermissionKey` types
- **Permission check**: `requirePermission(db, userId, orgId, permission)` — resolves org-level + team-level memberships, unions permissions, returns allow/deny; superadmin bypass
- **Superadmin utilities**: `requireSuperadmin(db, userId)` for superadmin-only routes; `getSuperadminUserIds(db)` for filtering superadmin-created resources from non-superadmin views
- **Permission resolution**: `MembershipService.getUserPermissions(userId)` returns `{ permissions: string[]; roles: string[] }` for the org (org + team memberships union)
- **Seeds**: `001-rbac` seeds permissions, roles, rolePermissions (idempotent); `007-rbac-preset-read` adds preset.read to org_admin and team_admin
- **Collections**: `roles`, `permissions`, `rolePermissions`, `memberships` read via direct DB access in middleware and membership service
- **Invariants**: Superadmin bypass; no membership → 403; insufficient permission → 403; system roles have `isSystem: true` in seed
- **SYS-3**: Seed RBAC Roles & Permissions — fully implemented via 001-rbac seed

## API Endpoints (Implemented)

RBAC has no public routes. It is internal middleware. Route handlers call `requirePermission` or `requireSuperadmin` directly.

| Method | Path | Auth Required | Permission | Purpose |
|--------|------|---------------|------------|---------|
| N/A | N/A | N/A | N/A | RBAC is middleware; no dedicated endpoints |

## Code Structure

| File | Lines | Purpose |
|------|-------|---------|
| `apps/control-plane/src/lib/modules/rbac/rbac.schema.ts` | 228 | Interfaces for Role, Permission, RolePermission; PERMISSION_KEYS, PERMISSION_DEFINITIONS, ROLE_DEFINITIONS |
| `apps/control-plane/src/lib/middleware/rbac.ts` | 131 | `requirePermission`, `requireSuperadmin`, `getSuperadminUserIds` — direct DB access, no dedicated repository |
| `apps/control-plane/src/lib/db/seeds/001-rbac.ts` | 101 | Seeds permissions, roles, rolePermissions (SYS-3) |
| `apps/control-plane/src/lib/db/seeds/007-rbac-preset-read.ts` | 46 | Adds preset.read to org_admin and team_admin |
| `apps/control-plane/src/lib/modules/membership/membership.service.ts` | 295 | `getUserPermissions(userId)` — permission resolution for org-scoped memberships |

**Note**: Design spec lists `rbac.repository.ts` and `rbac.service.ts` — these do not exist. Permission logic lives in `middleware/rbac.ts` (direct DB) and `membership.service.ts` (getUserPermissions).

## Supported Workflows

- **SYS-3 Seed RBAC Roles & Permissions**: Fully supported via 001-rbac seed
- **Permission checks on routes**: All org-scoped and team-scoped API routes use `requirePermission(db, session.user.id, orgId, permission)` before handling requests
- **Superadmin-only routes**: Admin/superadmin routes use `requireSuperadmin(db, session.user.id)`
- **Effective permissions**: Union of org-level + team-level role permissions (design invariant satisfied)
- **Superadmin bypass**: Superadmin has all permissions; no per-permission check needed

## Gaps: Design vs Implementation

| Design Spec | Implementation | Gap |
|-------------|----------------|-----|
| `checkPermission(userId, organizationId, teamId?, requiredPermission)` | `requirePermission(db, userId, orgId, permission)` | No `teamId` parameter; always uses union of org + all team memberships. Cannot scope check to a specific team. |
| `getUserPermissions(userId, organizationId, teamId?)` | `MembershipService.getUserPermissions(userId)` | No explicit `organizationId` or `teamId` params; org is implicit via service constructor. Always returns union of org + team permissions. |
| Cache (Redis/in-memory) | None | No caching of resolved permissions; every request hits DB for roles, rolePermissions, permissions. |
| Permission cache invalidation on membership/role-permission changes | N/A | No cache, so no invalidation logic. |
| `rbac.repository.ts` | Not present | Permission/role/membership reads are inline in middleware and membership service. |
| `rbac.service.ts` | Not present | No dedicated RBAC service; logic split between middleware and membership module. |
| Custom roles (Enterprise tier) | Not implemented | Design: "Org Admins can create custom roles (Enterprise tier) from the global permission set." No custom role CRUD. |
| `isSystem` invariant enforcement | Seed sets `isSystem: true` | No runtime enforcement that system roles cannot be deleted/renamed by Org Admins (no custom role UI exists yet). |

## Integration Points

| Module | Integration |
|--------|-------------|
| **Auth** | Provides `session.user.id`; RBAC middleware requires authenticated user. |
| **Membership** | Reads `memberships` for userId + organizationId; `MembershipService.getUserPermissions` resolves permissions via roles/rolePermissions. |
| **Organization** | Routes resolve `orgId` from URL; `requirePermission` uses it. |
| **Team** | `requirePermission` includes team-level memberships in union; team routes pass orgId only. |
| **Seeds** | 002-superadmin, 006-superadmin-default-org, 007-rbac-preset-read depend on 001-rbac. |
| **API routes** | Billing, benchmarks, datasets, presets, projects, teams, members, invites, api-keys, decisions, analysis all call `requirePermission`. Superadmin routes call `requireSuperadmin`. |

## Enhancement Context

- **Caching**: Adding Redis/in-memory cache for resolved permissions would reduce DB load; invalidation must run on membership create/update/delete and role-permission changes.
- **Team-scoped checks**: If routes need "permission in this specific team" semantics, `requirePermission` would need an optional `teamId` and logic to restrict to org + that team's memberships.
- **Custom roles**: Enterprise tier would require `rbac.repository.ts`, `rbac.service.ts`, and org-scoped role CRUD with `isSystem: false` roles.
- **Direct DB access**: Middleware and membership service query `roles`, `permissions`, `rolePermissions`, `memberships` directly. Extracting to `rbac.repository.ts` would centralize access and simplify caching.
- **SYS-4**: The global model registry is no longer seeded. Providers and models come from connecting a provider and ingesting its models.
