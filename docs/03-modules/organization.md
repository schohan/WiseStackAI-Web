# Module: Organization

## Purpose

An organization is the tenant. Every org-scoped record carries `organizationId`, and every
`/api/orgs/[orgId]/...` route resolves the org before it does anything else.

## What it does

- Creates an org and provisions it: org document, billing account, a default "General" team,
  and the owner's memberships (or an `org_admin` invite record when the owner has no account yet;
  provisioning itself sends no email).
- Returns the org with member and team counts, and lets an org admin rename it or change settings.
- Suspends and reactivates an org (superadmin only). Suspension blocks the org everywhere.

## Access

- Self-service create (`POST /api/orgs`): any signed-in user who has no membership yet. The org
  starts on the `free` plan and the caller becomes `org_admin` of the org and `team_admin` of "General".
- Superadmin create: `POST /api/admin/organizations` calls the same `createOrganization`, with any plan
  and owner email.
- Read: any member of the org, or a superadmin (`resolveTenantContext` in `lib/middleware/tenant-context.ts`).
- Update: `org.manage`. The route rejects `settings.modelAccess`, `settings.governance` and
  `settings.operational`; those have their own routes (operational is superadmin only).
- Suspend / activate: superadmin, through `pages/api/admin/organizations/[orgId]/`.

### Suspension

Status is `active`, `suspended` or `deactivated`; `deactivated` is treated like `suspended`
(`BLOCKED_ORG_STATUSES` in `lib/modules/organization/org-suspension.ts`). It is enforced in three places:

- `guardSuspendedOrgs`, run by `src/middleware.ts` before every route:
  `/api/orgs/<id>/...` answers 403 `ORG_SUSPENDED` (superadmins pass), and an `/app` user whose
  every org is suspended is sent to `/app/suspended`.
- `requireAuth` in `lib/middleware/auth.ts` refuses API keys of a suspended org.
- The drift scheduler skips suspended orgs.

Data is kept. Steps and checks: [runbook 12](../runbooks/12-org-suspension-and-deletion.md).

### Model access

Which model creators and hosting providers an org may use (`lib/modules/model-access/`), stored at
`organizations.settings.modelAccess` and edited at **Settings → Model access**
(`pages/app/settings/model-access.astro`, `PUT /api/orgs/[orgId]/model-access`, `org.manage`).
The model filter (`lib/find/model-filter.ts`) applies two layers:

1. Org model access (creators and hosts). Hard; the server refuses runs with 400
   `MODELS_OUTSIDE_ORG_ACCESS` (`lib/modules/model-access/model-refusal.ts`).
2. The scenario's discovery task. Soft; pickers only.

There are no compliance filters. HIPAA, GDPR and SOC 2 depend on the host, the contract and how data is
handled, not on the model. The `compliancePolicies` collection, the projects' `requirements.compliance`
and the catalog's compliance fields may still hold old values; nothing reads them, apart from migrations.

## Data

`organizations` (`lib/modules/organization/organization.schema.ts`):

```
{ _id, name, slug (unique), ownerId | null,
  plan: "free" | "starter" | "growth" | "enterprise",   // old ids team/platform/business are normalized on read
  settings: { industry?, size?, region?, timezone?, defaultProjectConfig,
              complianceRequirements, budgetThresholds,
              operational?: { auditLogRetentionWeeks?, fileRetentionDays?, auditLegalHold? } },
  featureFlags: { ... },
  status: "active" | "suspended" | "deactivated",
  createdAt, updatedAt }
```

- Legacy plan ids `team` and `platform` are normalized on read (`normalizeOrganizationPlan`).
- Plan limits live in `lib/features/billing/workflows/accounts/plan-config.ts`. Feature flags are
  resolved by the [system-config module](system-config.md). The org document's own `featureFlags`
  (copied from the plan defaults at creation) is not read for access decisions. Tenants can't
  change flags: `PUT /api/orgs/[orgId]` refuses `featureFlags`; superadmins override them per org.
- Audit retention: `resolveAuditLogRetentionWeeks` uses the operational override, else the plan
  default, with a 52-week floor on Enterprise.

Provisioning also writes `billingAccounts`, `teams`, `memberships` and (for a new owner) `invites`.
Audit actions: `org.create`, `org.update`, `org.suspend`, `org.activate`.

## Routes

Folder: `pages/api/orgs/` plus `pages/api/admin/organizations/`.

| Method | Route | Access |
| --- | --- | --- |
| POST | `/api/orgs` | Signed in, no existing membership |
| GET | `/api/orgs/[orgId]` | Member or superadmin |
| PUT | `/api/orgs/[orgId]` | `org.manage` |
| GET, POST | `/api/admin/organizations` | Superadmin |
| GET, PUT | `/api/admin/organizations/[orgId]` | Superadmin |
| PUT | `/api/admin/organizations/[orgId]/suspend`, `.../activate` | Superadmin |
| PUT | `/api/admin/organizations/[orgId]/operational` | Superadmin (retention, legal hold, per-org flag overrides) |

## Code map

| File | Role |
| --- | --- |
| `lib/modules/organization/organization.schema.ts` | Document, plan ids, default settings, audit retention |
| `lib/modules/organization/organization.repository.ts` | `organizations` data access |
| `lib/modules/organization/organization.service.ts` | Provisioning, update, suspend/activate, stats |
| `lib/modules/organization/org-suspension.ts` | Suspension guard and helpers |
| `pages/api/orgs/index.ts`, `pages/api/orgs/[orgId]/index.ts` | Self-service create, read, update |

## Not built

- Listing a user's orgs (`GET /api/orgs`). Superadmins use `/api/superadmin/organizations`.
- Deleting an org or its data. To retire an org, suspend it.
- Atomic provisioning: steps run one after another with no transaction, so a failure mid-way
  leaves the earlier records in place.
- Self-service users can belong to only one org; more than one needs a superadmin or an invite.
