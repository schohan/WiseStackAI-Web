# Runbook: Org suspension and deletion

## What and when

A superadmin suspends an org (for non-payment or abuse) or reactivates it. Suspension cuts the org off at once: its members, API keys and agents can't use it, and its scheduled drift scans stop. Data is kept. There is no org deletion in the app yet (see Gaps). Superadmin only.

## What suspension blocks

| Who or what | While suspended |
| --- | --- |
| Members (browser) | Every `/app` page sends them to `/app/suspended`, unless they belong to another org that is active |
| Org APIs (`/api/orgs/<id>/…`) | 403 `ORG_SUSPENDED`, whatever the route |
| The org's API keys, MCP and A2A | 403 `ORG_SUSPENDED` |
| Scheduled drift scans | Skipped (no scan, no charge); the turn is still recorded |
| Superadmins | Full access, including "Assume organization" |
| Jobs already running | Still report back, so results and refunds settle |

Status `deactivated` is treated the same as `suspended`.

## Code path

1. UI: `src/pages/app/admin/tenants.astro`.
2. Suspend: `src/pages/api/admin/organizations/[orgId]/suspend.ts` → `OrganizationService.suspendOrganization` in `src/lib/modules/organization/organization.service.ts`. It sets `status: "suspended"` and writes the `org.suspend` audit entry. Activate: `src/pages/api/admin/organizations/[orgId]/activate.ts` → `activateOrganization`.
3. Enforcement lives in `src/lib/modules/organization/org-suspension.ts`:
   - `guardSuspendedOrgs` runs before every route from `src/middleware.ts`. For active orgs it costs one indexed lookup.
   - `chooseOrgMembership` picks the org the app opens, preferring one that isn't suspended. `getAppUserContext` in `src/lib/app-user-context.ts` uses it too.
   - API keys: `requireAuth` in `src/lib/middleware/auth.ts` refuses keys of a suspended org.
   - Drift: `runDueDriftScans` in `src/lib/features/drift/workflows/watch/drift-scheduler.ts` skips them.
4. The page members see: `src/pages/app/suspended.astro`.

## Data

| Collection | Notes |
| --- | --- |
| `organizations` | `status`: `active`, `suspended` or `deactivated` (missing means active) |
| `auditLogs` | `org.suspend`, `org.activate` |

## Settings

None.

## Test it

- Unit: `npx vitest run src/test/modules/organization src/test/agent-access`.
- E2E: `pnpm test:e2e superadmin.spec.ts` (E2E-F2-002 suspends and activates).
- Manual: suspend a throwaway org on Tenants. As its member, any `/app` page shows "<org> is suspended", and `fetch('/api/orgs/<id>/projects')` returns 403 `ORG_SUSPENDED`. Activate it; `/app/suspended` sends them back to the dashboard.

## Debug it

- `db.organizations.find({status: {$in: ["suspended", "deactivated"]}}, {name:1, status:1})`.
- `db.auditLogs.find({action: /^org\./, resourceId: O}).sort({createdAt:-1})` shows who suspended it and when.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| A member still gets in | They belong to another, active org, and see that one | Expected |
| Members see "suspended" after reactivation | Their org's `status` isn't `active` | Check the org document; activate again |
| An integration starts failing with `ORG_SUSPENDED` | Its API key belongs to the suspended org | Expected; activate the org to restore it |

## Gaps

- **No org deletion in the app.** No route or service method deletes an org. `deploy/ops tenant <env> <org-id> [--delete]` ([scripts/tenant-data.js](../../scripts/tenant-data.js)) counts or deletes a suspended org's database records; uploads and the Stripe customer are removed by hand. Steps: [playbook 07](../playbooks/07-suspend-or-delete-a-tenant.md).

## Undo

Activate the org on Tenants. Access returns on the next request; nothing else needs restoring.
