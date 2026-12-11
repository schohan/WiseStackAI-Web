# Runbook: Roles and access

## What and when

Use this when someone gets "Forbidden" or sees too much. Access is a membership with a role, and a role is a set of permission keys. Org admins change roles (`member.manage`). Superadmins can act on any org.

## Code path

1. Every API route calls `requireAuth`, then `resolveTenantContext`, then `requirePermission(db, userId, orgId, "<key>")`. All three are in `apps/control-plane/src/lib/middleware/`. Permission checks live in `apps/control-plane/src/lib/middleware/rbac.ts`.
2. Only active memberships grant access. A membership with no status counts as active.
3. An org-level membership applies to every team. A team-level membership applies only to that team.
4. Roles and permissions are seeded and re-synced on every seed run: `apps/control-plane/src/lib/db/seeds/001-rbac.ts` and `apps/control-plane/src/lib/db/seeds/016-rbac-sync.ts`.
5. Role change: `apps/control-plane/src/pages/api/orgs/[orgId]/members/[memberId].ts` (PUT) → `MembershipService.changeRole` in `apps/control-plane/src/lib/modules/membership/membership.service.ts`. It refuses to remove the last org admin.
6. Model access lists, which limit the models an org may use: `apps/control-plane/src/lib/modules/model-access/model-access.ts`.

## Data

| Collection | Notes |
| --- | --- |
| `roles` | `superadmin`, `org_admin`, `org_member`, `team_admin`, `team_member`, `viewer` |
| `permissions`, `rolePermissions` | Permission keys such as `org.manage`, `billing.view`, `dataset.create` |
| `memberships` | `organizationId`, `teamId` (null means org-level), `roleId`, `status` |

## Settings

None. A change to permissions means a seed change plus a seed run.

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/rbac apps/control-plane/src/lib/modules/rbac`.
- E2E: `pnpm test:e2e edge-tenant-isolation.spec.ts org-admin.spec.ts`.
- Inventory of which route needs which permission: `npx tsx scripts/permission-inventory.ts`.

## Debug it

Who can do what, for user `U` in org `O`:

```js
const m = db.memberships.find({userId: U, organizationId: O}).toArray();
const roleIds = m.map(x => x.roleId);
db.rolePermissions.aggregate([
  {$match: {roleId: {$in: roleIds}}},
  {$lookup: {from: "permissions", localField: "permissionId", foreignField: "_id", as: "p"}},
  {$project: {key: {$first: "$p.key"}}}
]);
```

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| 403 `FORBIDDEN` on one action | The role lacks that permission key | Change the role, or the seed if the role itself is wrong |
| 403 on everything in an org | Membership is `deactivated` or `deleted` | Reactivate or restore (see 11) |
| Member sees some teams' projects but not others | Team-level membership | Add an org-level role, or add them to the team |
| "Cannot remove the last org_admin from the organization" | Safety check | Promote someone else first |

## Undo

Change the role back. Every role change is in `auditLogs`.
