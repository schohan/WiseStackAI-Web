# Runbook: Roles and access

## What and when

Use this when someone gets "Forbidden" or sees too much. Access is a membership with a role, and a role is a set of permission keys. Org admins change roles (`member.manage`). Superadmins can act on any org.

Superadmins can find Tenants, Feature Flags, and other platform-wide tools under **Platform administration** in the application sidebar.

## Code path

1. Every API route calls `requireAuth`, then `resolveTenantContext`, then `requirePermission(db, userId, orgId, "<key>")`. All three are in `apps/control-plane/src/lib/middleware/`. Permission checks live in `apps/control-plane/src/lib/middleware/rbac.ts`.
2. Only active memberships grant access. A membership with no status counts as active.
3. An org-level membership applies to every team. A team-level membership applies only to that team.
   Use the **Active team** selector in the header to change teams. On narrow screens it sits below the main header controls.
4. Roles and permissions are seeded and re-synced on every seed run: `apps/control-plane/src/lib/db/seeds/001-rbac.ts` and `apps/control-plane/src/lib/db/seeds/016-rbac-sync.ts`.
5. Role change: `apps/control-plane/src/pages/api/orgs/[orgId]/members/[memberId].ts` (PUT) → `MembershipService.changeRole` in `apps/control-plane/src/lib/modules/membership/membership.service.ts`. It refuses to remove the last org admin.
6. Model access lists, which limit the models an org may use: `apps/control-plane/src/lib/modules/model-access/model-access.ts`. The Model Registry (`/app/registry`) lists only the models these lists allow by default. Members can untick **Approved by my organization only** to see the rest, which are labeled as not allowed. The browser sends `approvedFor=<orgId>` to `apps/control-plane/src/pages/api/registry/inference-models/index.ts`, and the route checks membership with `resolveTenantContext` before applying the lists.
7. Assume an organization (superadmin acts as an org without a membership). Use **Account → Assume organization** in the top-right header (`apps/control-plane/src/components/superadmin/AssumeOrgSwitcher.svelte`), **Assume organization** on the tenant page (`apps/control-plane/src/components/admin/TenantDetail.svelte`), or **Assume** on a row of the tenants list (`apps/control-plane/src/components/admin/TenantList.svelte`). While acting as an organization, use **Clear** next to **Viewing as** in the header to exit. The list shows its **Assume** button only when `apps/control-plane/src/pages/app/admin/tenants.astro` passes `canAssume` (the viewer is a superadmin); others are sent to `/app` before the list loads. The tenant page and the list rows share `assumeOrgAndOpenApp`. All three call `apps/control-plane/src/lib/assume-org-api.ts`, which posts `{ orgId }` (or `{ clear: true }`) to `apps/control-plane/src/pages/api/superadmin/assume-org.ts`. The route sets the `wisestack_assumed_org_id` cookie (7 days) and clears the active team. `getAppUserContext` in `apps/control-plane/src/lib/app-user-context.ts` reads that cookie and opens the org as `assumedOrg`. No database change. Send new callers through the helper too: the route takes its body type from it.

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
- Assume org: `npx vitest run apps/control-plane/src/test/modules/superadmin/assume-org.test.ts` and `pnpm test:e2e superadmin.spec.ts -g "F2-00[345]"` (tenant page, list rows, org admin gets no Assume).
- Header navigation: `pnpm test:e2e app-header.spec.ts` (keyboard access, billing link, and assume and clear on a narrow screen).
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
| Tenant page or list: "Could not assume …" | `POST /api/superadmin/assume-org` answered 400 `VALIDATION_ERROR` (body without `orgId`), 404 (org gone) or 403 (not a superadmin) | Post through `apps/control-plane/src/lib/assume-org-api.ts`. Check the response in the browser's network tab |
| Header says "Viewing as: All organizations" after assuming | A page passes "All organizations" for every superadmin. Pass `ctx.orgName` when `ctx.assumedOrg` is set (see `apps/control-plane/src/pages/app/index.astro`) | Fix that page's `orgName` prop |
| Superadmin still sees their own org after assuming | Cookie not set or not sent | Check `wisestack_assumed_org_id` in the browser. **Clear** in the header removes it |

## Undo

Change the role back. Every role change is in `auditLogs`.
