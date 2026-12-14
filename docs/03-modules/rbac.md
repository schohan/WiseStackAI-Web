# Module: RBAC

## Purpose

Decides whether a user may do something in an org. There are no RBAC routes; route handlers call
the helpers in `lib/middleware/rbac.ts`. The full list of permissions, which system role holds each,
and the feature flag defaults are in the generated
[permission and flag inventory](rbac/permission-and-flag-inventory.md) (`pnpm docs:inventory`,
from `lib/modules/rbac/rbac.schema.ts`; do not edit it by hand).

## How a permission is resolved

1. **Superadmin first.** If the user has any membership with the `superadmin` role (in any org),
   `requirePermission`, `requireAnyPermission` and `requireOrgAdmin` allow the call, and
   `permissionKeysForUser` returns every key.
2. **Active memberships in the org.** Otherwise the helper loads the user's memberships with
   `organizationId` = the org and status `active` (a missing status counts as active). None gives 403
   `NO_MEMBERSHIP`.
3. **Union of roles.** Org-level memberships (`teamId: null`) and team memberships in that org are all
   used; their roles' `rolePermissions` are joined to `permissions` and the keys are unioned. The team
   of the request does not narrow this.
4. **Check.** `requirePermission` needs the one key, `requireAnyPermission` any of a list. A miss
   gives 403 `INSUFFICIENT_PERMISSION`.

Membership status is `active`, `deactivated` or `deleted` (`MEMBERSHIP_STATUS` in
`lib/modules/membership/membership.schema.ts`). Deactivated and deleted memberships grant nothing.

## Helpers

| Helper | Use |
| --- | --- |
| `requirePermission(db, userId, orgId, key)` | Standard route check. For an API-key request it first checks the key's grant (`assertApiKeyGrant`: key belongs to this org, `enableApiAccess`, key carries the permission) and then audits the machine call. |
| `requireAnyPermission(db, userId, orgId, keys)` | Any of several keys (e.g. `team.view` or `team.manage`). No API-key grant check. |
| `requireMachineAccess(db, session, orgId, key)` | Explicit API-key check: grant plus the key creator's current role. |
| `requireOrgAdmin(db, userId, orgId)` | Active `org_admin` membership in the org, or superadmin. |
| `requireSuperadmin` / `requireSuperadminOrNotFound` | Platform admin routes; the second answers 404 so the route does not leak. |
| `permissionKeysForUser` | Key set for server logic; superadmin gets all keys. |
| `getPermissionsForUserInOrg` | Key list for UI visibility. Does not expand superadmin; callers pass `isSuperadmin` to `hasPermission` in `lib/permissions.ts`. |
| `getSuperadminUserIds` | Used to hide superadmin-owned projects from other users. |

Org membership itself (any status, or superadmin) is checked earlier by `resolveTenantContext`
(`lib/middleware/tenant-context.ts`). Suspended orgs are refused before the route runs (see
[organization](organization.md)).

## Roles

Six system roles are seeded from `ROLE_DEFINITIONS` (`lib/db/seeds/001-rbac.ts`), all `isSystem: true`:

| Role | Scope | Notes |
| --- | --- | --- |
| `superadmin` | system | Platform operator; every permission everywhere |
| `org_admin` | organization | Full org control; org creators get this plus `team_admin` on General |
| `org_member` | organization | Regular member |
| `viewer` | organization | Read-only; also blocked from prompt writes (see [prompts](prompts.md)) |
| `team_admin` | team | Manages one team |
| `team_member` | team | Works in one team |

Which keys each role holds is in the inventory, not here.

## Data

`roles` (`name`, `scope`, `description`, `isSystem`), `permissions` (`key`, `description`),
`rolePermissions` (`roleId`, `permissionId`), and `memberships` (`userId`, `organizationId`,
`teamId`, `roleId`, `status`). Seeds and migrations add new keys to existing databases.

## Code map

| File | Role |
| --- | --- |
| `lib/modules/rbac/rbac.schema.ts` | Permission keys, descriptions, role definitions |
| `lib/modules/rbac/permission-inventory.ts` | Builds the inventory table |
| `lib/middleware/rbac.ts` | All resolution helpers |
| `lib/middleware/api-key-access.ts` | API-key grant check and machine-call audit |
| `lib/permissions.ts` | Client-side `hasPermission` and per-feature helpers |

## Not built

- Custom roles. `enableCustomRoles` is a flag, but there is no route or UI to create a role, and
  roles have no organization field.
- Permission caching. Every check reads MongoDB.
