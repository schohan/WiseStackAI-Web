# Runbook: Billing and credits

## What and when

Every paid action spends credits from one balance per org. Credits come from the plan allowance, credit packs, auto top-off or a superadmin grant. Viewing needs `billing.view`; changing the plan or buying needs `billing.manage`. Plans and payments go through Stripe.

Open **Account → Billing & credits** in the top-right header to check the current organization's balance and open Billing. **Settings → Billing** also opens the billing page.

## Code path

1. One ledger: `BillingService` in `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.service.ts`.
   - `deductCredits` lowers the balance atomically, only if enough is left; otherwise it throws `InsufficientCreditsError`.
   - `addCredits` adds credits.
   - Every change writes one `creditUsageRecords` row.
2. Costs: `apps/control-plane/src/lib/features/billing/workflows/accounts/credit-costs.ts`. Plans and limits: `apps/control-plane/src/lib/features/billing/workflows/accounts/plan-config.ts` and `apps/control-plane/src/lib/features/billing/workflows/accounts/plan-tiers.ts`.
3. Effective limits are plan defaults plus any per-org override on the billing account: `effectiveOrgLimits` in `apps/control-plane/src/lib/features/billing/workflows/accounts/org-limits.ts`. Projects and datasets check these.
4. Org UI: `apps/control-plane/src/pages/app/settings/billing.astro` → `apps/control-plane/src/pages/api/orgs/[orgId]/billing/index.ts`, `checkout.ts`, `credit-packs.ts`, `auto-top-off.ts` and `portal.ts` in the same folder.
5. Stripe: checkout or the portal sends the user to Stripe. Stripe calls `apps/control-plane/src/pages/api/webhooks/stripe.ts`, and `apps/control-plane/src/lib/features/billing/workflows/accounts/stripe.ts` handles `checkout.session.completed`, `customer.subscription.*`, `invoice.paid` and `invoice.payment_failed`.
6. Superadmin grant: `apps/control-plane/src/pages/api/admin/billing/[orgId]/credits.ts` (POST `{amount}`; ledger reason `admin_grant`).
7. Simulated payments: `apps/control-plane/src/pages/api/orgs/[orgId]/billing/mock-purchase.ts` and `mock-change-plan.ts` add credits or change the plan with no payment, and auto top-off adds a mock pack. All three run only when `BILLING_MOCK_PAYMENTS` allows it (on outside production, off in production unless set to `true`; `apps/control-plane/src/lib/features/billing/workflows/accounts/mock-payments.ts`).
8. AI generation limits (per-generation cap, monthly budget) sit on top of the balance; see 07.

## Data

| Collection | Notes |
| --- | --- |
| `billingAccounts` | `plan`, `creditBalance`, `limits` (per-org overrides), Stripe ids |
| `creditUsageRecords` | `amount` (negative = spend), `reason`, `createdAt`; the source of truth |
| `billingCommerceEvents` | What Stripe reported |

Ledger reasons: `plan_allowance`, `monthly_allowance`, `top_up`, `admin_grant`, `refund`, `adjustment`, `benchmark_run`, `quick_compare`, `quick_prompt`, `golden_synthesis`, `drift_monitor`, `quality_analysis`, `safety_analysis`, `storage_overage`, `archive`. Nothing writes `drift_monitor`, `quality_analysis` or `safety_analysis` today (drift scans are free; see 13).

## Settings

`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, Stripe price ids; `FREE_SEED_CREDITS` (1,000).

## Test it

- Unit: `npx vitest run apps/control-plane/src/test/modules/billing apps/control-plane/src/lib/features/billing`.
- E2E: `pnpm test:e2e purchase-upgrade.spec.ts finance-user.spec.ts`.
- Manual: as an org admin, buy a pack with mock purchase, then check that `creditUsageRecords` has a `top_up` row and the balance went up by the same amount.

## Debug it

- Does the balance match the ledger? Compare `db.billingAccounts.findOne({organizationId: O}).creditBalance` with:

```js
db.creditUsageRecords.aggregate([{$match: {organizationId: O}}, {$group: {_id: null, sum: {$sum: "$amount"}}}])
```

- Webhook problems: Admin → Billing → org → commerce events, and the Stripe dashboard's delivery log.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Insufficient credits…" | Balance below the cost | Top up, or a superadmin grants credits |
| Paid, but the plan didn't change | Webhook rejected (wrong `STRIPE_WEBHOOK_SECRET`) | Fix the secret; resend the event from Stripe |
| "Stripe is not configured" | No `STRIPE_SECRET_KEY` | Set it, or use the mock purchase in development |
| 403 `MOCK_PAYMENTS_DISABLED`; no buy or plan forms on Billing | Simulated payments are off (the default in production) | Expected in production. On a demo deployment, set `BILLING_MOCK_PAYMENTS=true` |
| Auto top-off never fires | Simulated payments are off | As above |
| A member gets 403 on the balance | Lacks `billing.view` | Expected; dataset creators see it in the drafting panel |
| Need a custom limit for one org | There is no UI or API for overrides | Set `billingAccounts.limits.<key>` in the database (gap) |

## Undo

Credits charged by mistake: give them back with the admin grant (`apps/control-plane/src/pages/api/admin/billing/[orgId]/credits.ts`; positive whole numbers only, ledger reason `admin_grant`, put the reason in the note). There is no API to take credits away: a grant made by mistake needs a manual `adjustment` ledger row and a matching `creditBalance` change. Never edit `creditBalance` without a matching ledger row.
