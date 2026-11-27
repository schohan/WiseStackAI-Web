# Module: RBAC

## Responsibility

Evaluates permissions for every authenticated request by resolving user memberships and role-permission mappings.

## Public API

No public routes — RBAC is internal middleware.

| Function | Purpose |
| --- | --- |
| `checkPermission(userId, organizationId, teamId?, requiredPermission)` | Returns allow/deny. Used by all route handlers. |
| `getUserPermissions(userId, organizationId, teamId?)` | Returns the full set of permissions for a user in a given scope. |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `roles` | Read | System and custom role definitions |
| `permissions` | Read | Granular permission definitions |
| `rolePermissions` | Read | Role-to-permission mappings |
| `memberships` | Read | User-to-org/team role assignments |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Auth middleware | Provides authenticated `userId` on request context |
| Cache (Redis/in-memory) | Caches resolved permissions to avoid repeated DB lookups |

## Permissions Required

RBAC itself does not check permissions — it **is** the permission checker. The RBAC seed data (SYS-3) creates the following system permissions:

`org.create`, `org.manage`, `org.delete`, `org.view`, `team.create`, `team.manage`, `team.delete`, `team.view`, `member.invite`, `member.remove`, `member.manage`, `project.create`, `project.read`, `project.update`, `project.delete`, `preset.create`, `preset.read`, `preset.update`, `preset.delete`, `dataset.create`, `dataset.read`, `dataset.update`, `dataset.delete`, `evaluation.run`, `evaluation.read`, `evaluation.export`, `modelMatcher.run`, `modelMatcher.read`, `model.browse`, `model.manage`, `compliance.configure`, `compliance.view`, `billing.manage`, `billing.view`, `audit.read`, `audit.export`, `system.configure`, `drift.configure`, `drift.view`, `report.generate`, `report.export`, `apikey.create`, `apikey.revoke`

## Invariants

- System roles (`isSystem: true`) cannot be deleted or renamed by Org Admins.
- Org Admins can create custom roles (Enterprise tier) from the global permission set.
- Permission checks always resolve org-level + team-level memberships. A user's effective permissions are the union of their org role permissions and team role permissions.
- If no membership exists for the user in the given scope, access is denied (403).
- Superadmin role bypasses all permission checks.
- Permission cache is invalidated when memberships or role-permission mappings change.

## System Roles

| Role | Scope | Key Permissions |
| --- | --- | --- |
| `superadmin` | System-wide | All permissions |
| `org_admin` | Organization | org.manage, team.create/manage/delete, member.invite/remove/manage, billing.manage, audit.read, apikey.create/revoke |
| `org_member` | Organization | team.view, project.create/read, preset.read, model.browse, audit.read (own team) |
| `team_admin` | Team | project.create/update/delete, member.invite, preset.create/update, dataset.create/update, evaluation.run |
| `team_member` | Team | project.create/read/update, preset.create/read, dataset.create/read, evaluation.run/read |
| `viewer` | Organization | project.read, preset.read, dataset.read, evaluation.read, compliance.view, billing.view, audit.read, report.export |

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/modules/rbac/rbac.schema.ts` | Interfaces for Role, Permission, RolePermission |
| `apps/control-plane/src/lib/modules/rbac/rbac.repository.ts` | Data access for roles, permissions, rolePermissions, memberships |
| `apps/control-plane/src/lib/modules/rbac/rbac.service.ts` | Permission resolution logic, caching, and enforcement |
| `apps/control-plane/src/lib/middleware/rbac.ts` | Middleware function wired into the request pipeline |

## System Use Cases

- **SYS-3:** Seed RBAC Roles & Permissions
