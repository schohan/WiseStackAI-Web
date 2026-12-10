# Runbook: Org suspension and deletion

## What and when

A superadmin suspends an org (for non-payment or abuse) or reactivates it. **Read the gaps first**: suspension is recorded but not enforced, and there is no org deletion. Superadmin only.

## Gaps (as of this writing)

1. **Suspension isn't enforced.** No middleware or service checks `organizations.status`; only the admin tenant list reads it. Members of a suspended org keep full access, including spending credits.
2. **No org deletion.** No route, service method or script deletes an org or its data.
3. **Two copies of the admin org routes.** `apps/control-plane/src/pages/api/admin/orgs/` and `apps/control-plane/src/pages/api/admin/organizations/` are identical. Change both, or remove one.

Until these are fixed, use the workarounds under Undo and "To cut off an org".

## Code path

1. UI: `apps/control-plane/src/pages/app/admin/tenants.astro`.
2. Suspend: `apps/control-plane/src/pages/api/admin/orgs/[orgId]/suspend.ts` → `OrganizationService.suspendOrganization` in `apps/control-plane/src/lib/modules/organization/organization.service.ts`. It sets `status: "suspended"` and writes the `org.suspend` audit entry.
3. Activate: `apps/control-plane/src/pages/api/admin/orgs/[orgId]/activate.ts` → `activateOrganization`.
4. Operational details (contacts, notes): `apps/control-plane/src/pages/api/admin/orgs/[orgId]/operational.ts`.

## Data

| Collection | Notes |
| --- | --- |
| `organizations` | `status`: `active` or `suspended` |
| `auditLogs` | `org.suspend`, `org.activate` |

## Settings

None.

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/admin`.
- E2E: `pnpm test:e2e superadmin.spec.ts` (E2E-F2-002 suspends and activates).
- Manual: suspend a throwaway org on Tenants, then sign in as its admin. Today they still have full access; that is the gap above.

## Debug it

- `db.organizations.find({status: "suspended"}, {name:1})`.
- `db.auditLogs.find({action: /^org\./, resourceId: O}).sort({createdAt:-1})` shows who suspended it and when.

## To cut off an org now

Until suspension is enforced:

1. Suspend it (so the record is right).
2. Deactivate every member (see 11). Their next request gets a 403.
3. Delete their sessions: `db.sessions.deleteMany({userId: {$in: <member ids>}})`.
4. Revoke the org's API keys: `db.apiKeys.updateMany({organizationId: O, status: "active"}, {$set: {status: "revoked", revokedAt: new Date()}})`.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| Suspended org still works | Gap 1 | Use "To cut off an org now" |
| A change to one admin route has no effect | The UI calls the other copy (gap 3) | Change both |
| Asked to delete an org | Gap 2 | Cut it off as above; deletion needs an engineering change |

## Undo

Activate the org, then reactivate its members (see 11).
