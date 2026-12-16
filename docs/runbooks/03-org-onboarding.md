# Runbook: Org onboarding

## What and when

An org is created in one of two ways. Self-serve: a signed-in user with no org goes through onboarding. Provisioned: a superadmin creates a tenant for an owner's email. Either way the org gets a billing account, a "General" team and an org admin. Only a `free` org starts with 1,000 credits; a provisioned org on a paid plan starts at 0.

## Code path

1. Self-serve entry: `src/pages/app/onboarding.astro`. It sends superadmins and users who already have an org to `/app`.
2. `src/components/onboarding/OnboardingWizard.svelte` has 4 steps: Organization, AI defaults, Invite, Get started.
3. Step 1 posts to `src/pages/api/orgs/index.ts`, which calls `OrganizationService.createOrganization` in `src/lib/modules/organization/organization.service.ts`:
   - rejects a duplicate slug (`SlugConflictError`)
   - creates the org, then `createBillingAccount` (plan allowance in the ledger), then `createDefaultTeam`
   - if the owner's email has an account: the owner gets org admin and team admin memberships; otherwise an owner invite is created and emailed (`InviteService.deliverInvite`; the outcome is stored as `delivery` on the invite)
   - writes the `org.create` audit entry.
4. Step 2: `src/components/settings/AiDefaultsForm.svelte` → `src/pages/api/orgs/[orgId]/ai-defaults.ts` → `src/lib/modules/ai-defaults/ai-defaults.ts`. "Use these defaults" saves the 200-credit cap per generation. Picking a model saves an org choice.
5. Step 3: invites; see [user invite and onboarding](04-user-invite-and-onboarding.md).
6. Provisioned path: `src/pages/app/admin/tenants.astro` → `src/pages/api/admin/organizations/index.ts` (POST), which calls the same `createOrganization`.

## Data

| Collection or key | Notes |
| --- | --- |
| `organizations` | `plan` (`free` for self-serve), `status` |
| `billingAccounts`, `creditUsageRecords` | Balance 1,000 for a free org (0 otherwise); ledger reason `plan_allowance` |
| `teams`, `memberships` | "General" team; owner as `org_admin` and `team_admin` |
| `invites` | Only when the owner has no account yet |
| `systemConfig` (org scope) | `aiDefaults.*`, `platformModels.*` |
| `auditLogs` | `org.create` |

## Settings

Free credits: `FREE_SEED_CREDITS` in `src/lib/features/billing/workflows/accounts/plan-config.ts`. Plan limits come from the same folder (`org-limits.ts`).

## Test it

- Unit: `npx vitest run src/test/modules/ai-defaults src/test/modules/admin`.
- E2E: `pnpm test:e2e org-admin.spec.ts superadmin.spec.ts`.
- Manual: register a throwaway user at `/register`, finish the 4 steps, then run `db.billingAccounts.findOne({organizationId: <id>})` and expect `creditBalance: 1000`.
- There is no unit test for `createOrganization` itself. Add one before changing it.

## Debug it

- `db.organizations.find({name: /<name>/})` gives the org id.
- `db.memberships.find({organizationId: <id>})` should show the owner as active.
- `db.auditLogs.find({organizationId: <id>, action: "org.create"})` shows who created it.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Organization slug already exists" | Another org has the same name | Use another name |
| The owner can't see the org (provisioned path) | The owner had no account, so an invite was sent | They accept the invite (see 04) |
| The owner got no invite email (provisioned path) | Email is off in this environment, or the send failed: see `delivery` on the invite | Resend it from the org's Members page, or share the link by hand (see 04) |
| Onboarding sends the user to `/app` | They already have an org, or are a superadmin | Expected |
| The AI defaults step can't choose models | No provider connection | See [platform setup](02-platform-setup.md) |

## Undo

There is no org deletion. See [org suspension and deletion](12-org-suspension-and-deletion.md).
