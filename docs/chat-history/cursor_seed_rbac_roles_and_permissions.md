# Seed RBAC roles and permissions
_Exported on 2/18/2026 at 16:42:07 EST from Cursor (2.4.27)_

---

**User**

Run these instructions:
----

Task 1.2 — Seed RBAC Roles & Permissions
Implements: SYS-3 (Seed RBAC Roles & Permissions)

What gets built:

Seed script at src/lib/db/seeds/001-rbac.ts
Permission and role type definitions at src/lib/modules/rbac/rbac.schema.ts
Context files to attach:

docs/00-llm-context/system-summary.md
docs/00-llm-context/coding-standards.md
docs/01-platform/use-cases-system.md (SYS-3 section — full permissions and roles tables)
docs/03-modules/rbac/module-context.md
Prompt
## Context files (attached)
- docs/00-llm-context/system-summary.md
- docs/00-llm-context/coding-standards.md
- docs/01-platform/use-cases-system.md (SYS-3: Seed RBAC Roles & Permissions)
- docs/03-modules/rbac/module-context.md

## Task
Implement SYS-3: Seed RBAC Roles & Permissions for the WiseStackAI platform.

### What to generate

1. **Type definitions** at `src/lib/modules/rbac/rbac.schema.ts`
   - Interface for Permission document: { _id, key, description, createdAt }
   - Interface for Role document: { _id, name, scope, description, isSystem, createdAt }
   - Interface for RolePermission document: { _id, roleId, permissionId }
   - Constant arrays for all permission keys and role definitions from use-cases-system.md SYS-3

2. **Seed script** at `src/lib/db/seeds/001-rbac.ts`
   - Seeds all 37 permissions listed in SYS-3 (org.create, org.manage, ..., apikey.revoke)
   - Seeds all 6 system roles: superadmin, org_admin, org_member, team_admin, team_member, viewer
   - Creates rolePermissions mappings according to the System Roles table in SYS-3
   - Each role gets exactly the permissions listed in use-cases-system.md
   - Script is idempotent: checks if permission/role exists before inserting (by key/name)

3. **Seed runner** at `src/lib/db/run-seeds.ts`
   - Runs all seed scripts in order
   - Can be run with `npx tsx src/lib/db/run-seeds.ts`

### Constraints
- Use MongoDB native driver
- Idempotent: safe to re-run without duplicating data
- System roles have `isSystem: true` and cannot be deleted by org admins
- Permission keys use dot-notation: `resource.action`
- Follow coding-standards.md patterns


---

**Cursor**

Now let me also look at the existing database infrastructure to follow established patterns.

Let me also check the existing run-migrations script and see if there's already a modules directory.

I've read all the context files. Now I have a clear picture of the permissions (41 from the spec, not 37 — the spec is the source of truth), the 6 system roles, and their mappings. Let me create the three files.

Now let me add the `db:seed` script to `package.json` and verify everything compiles.

All the errors are in pre-existing `old/` files — none in our new files. Let me verify by checking specifically for errors in our new files.

All clean — no lint errors in any of the new files, and the TypeScript errors are all pre-existing in `old/` directories. Here's a summary of what was built:

---

### Files created

**1. `src/lib/modules/rbac/rbac.schema.ts`** — Type definitions and constant data

- `PermissionDocument`, `RoleDocument`, `RolePermissionDocument` interfaces
- `PERMISSION_KEYS` — 41 permission keys (the full set from SYS-3, which lists more than the "37" mentioned in the task title)
- `PERMISSION_DEFINITIONS` — each key with a human-readable description
- `ROLE_DEFINITIONS` — all 6 system roles (`superadmin`, `org_admin`, `org_member`, `team_admin`, `team_member`, `viewer`) with their scope, description, and exact permission mappings from the use-cases spec
- `PermissionKey` and `RoleName` types for type-safe usage throughout the codebase

**2. `src/lib/db/seeds/001-rbac.ts`** — Idempotent seed script

- `seedPermissions()` — inserts all permissions, skipping any that already exist (matched by `key`)
- `seedRolesAndMappings()` — inserts all roles (matched by `name`) and creates `rolePermissions` junction records (matched by `roleId` + `permissionId`)
- Exports a `Seed` interface consistent with the migration pattern, and `seed001Rbac` for the runner
- All roles are created with `isSystem: true`

**3. `src/lib/db/run-seeds.ts`** — CLI seed runner

- Mirrors the pattern of `run-migrations.ts` — uses `process.env` instead of `import.meta.env`
- Tracks applied seeds in a `_seeds` collection (version-based, same approach as `_migrations`)
- Run with `npx tsx src/lib/db/run-seeds.ts`

**4. `package.json`** — added `db:seed` script

```json
"db:seed": "tsx src/lib/db/run-seeds.ts"
```

You can now run seeds with `pnpm db:seed`.

---

**User**

Create test cases for Verification now:

@rbac.schema.ts (1) 

---

**Cursor**

Let me read the schema file and understand the existing test setup.

Now I have all the context. The vitest config references `./src/test/setup.ts` which doesn't exist yet, but that's a pre-existing issue. Let me create the test file.

The vitest config references a setup file at `./src/test/setup.ts` that doesn't exist. Let me create a minimal one so the test runner doesn't error out, then run the tests.

All 43 tests pass. Here's what the test suite covers:

**`src/test/modules/rbac/rbac.schema.test.ts`** — 43 tests across 10 describe blocks:

| Suite | What it verifies |
|---|---|
| **PERMISSION_KEYS** | All 41 SYS-3 permissions present, no extras, no duplicates, dot-notation format |
| **PERMISSION_DEFINITIONS** | 1:1 mapping to `PERMISSION_KEYS`, same order, non-empty descriptions |
| **ROLE_DEFINITIONS** | Exactly 6 roles, correct names, no duplicates, correct scopes, valid permission refs, no dupes within roles |
| **Role-permission mappings** | Each of the 6 roles has exactly the permissions listed in the SYS-3 spec table |
| **superadmin** | System scope, all permissions, references `PERMISSION_KEYS` directly |
| **viewer** | Organization scope, only read/view/export actions (no write/create/manage/delete) |
| **Cross-role constraints** | Only superadmin has `system.configure`, `org.create`, `org.delete`, `model.manage`; team-scoped roles lack org-admin permissions |

