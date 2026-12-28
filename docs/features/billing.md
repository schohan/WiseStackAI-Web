# Feature: Billing

## Purpose

Tracks each organization's plan, Stripe subscription, credit balance and credit ledger, and enforces plan limits.
Other features charge and refund credits through this ledger.

Non-goals:

- Spend reports over the ledger are [Spend](spend.md). Cost projections and guardrails are [FinOps](finops.md).
- Benchmarks, golden synthesis and quick compare decide what to charge; billing only stores the balance and ledger.
- Invoices are shown in the Stripe customer portal; there is no invoice API.

Plans are `free | starter | growth | enterprise`. The type also allows `business`, but it is an old id read as `growth` (like `team` → `starter` and `platform` → `growth`). Limits and monthly credits per plan are in
`lib/features/billing/workflows/accounts/plan-config.ts` (`PLAN_TIER_CONFIG`, `PLAN_PROJECT_LIMITS`,
`PLAN_MONTHLY_CREDITS`). They are not restated here.

## Workflows

### Read the account

Trigger: a member with `billing.view` opens Settings → Billing.

- `GET billing` returns plan, limits, usage, balance and drift add-on status. It also runs
  `reconcileDriftAddOnAtPeriodEnd`, which removes a cancelled drift add-on once the period has ended.
- `GET billing/credits` returns the balance and, optionally, paginated ledger history.
- `GET billing/plans` and `GET billing/credit-packs` list what can be bought.
- `POST billing` (`billing.manage`) creates the billing account if it is missing (`ensureBillingAccount`).

### Upgrade, cancel, reactivate

Trigger: a member with `billing.manage`.

1. `POST billing/checkout` opens a Stripe Checkout session: `subscription` mode for a plan, one-time for a
   credit pack. The browser sends only a `plan` or `packId`; the server looks up the price and credits. An
   organization that already has a subscription gets 409 `SUBSCRIPTION_EXISTS`.
2. `POST billing/subscription/change-plan` moves an existing subscription to a higher plan. The full new price
   is charged now and the billing month restarts today, with no proration, because a full month of credits
   follows. The plan changes only once that payment succeeds; if the card is declined the route returns
   `payment_required` with a link to pay the invoice. It refuses downgrades (cancel, then subscribe again), an
   overdue subscription, and one set to cancel.
3. `POST billing/subscription/cancel` sets cancel at period end; `POST billing/subscription/reactivate` clears it.
4. `POST billing/portal` opens the Stripe customer portal (payment method, invoices).
5. Enterprise has no price id; the plans list marks it "contact sales". A superadmin sets it with
   `PUT /api/admin/billing/[orgId]`.

### Stripe webhook

Trigger: Stripe posts to `/api/webhooks/stripe`. The signature is checked with `STRIPE_WEBHOOK_SECRET`, then
`stripe-webhooks.ts` handles the event.

| Event | Effect |
| --- | --- |
| `checkout.session.completed` / `async_payment_succeeded` | Adds a paid credit pack's credits (`top_up`). An unpaid bank debit waits |
| `checkout.session.async_payment_failed` | Marks the pack purchase failed |
| `customer.subscription.created` / `updated` / `deleted` | Makes plan, status, period end and cancellation match Stripe. Adds no credits. Ended means `free` and `cancelled`; out of retries means `free` and `past_due` until paid |
| `invoice.paid` | First month, renewal or upgrade: adds that month's credits (`monthly_allowance`), then syncs the subscription. A prorated line adds none |
| `invoice.payment_failed` | Records the failed payment and syncs the subscription (`past_due` while Stripe retries) |

Rules the handlers keep:

- **Credits once per payment.** Each paid grant has a unique `grantKey` (`stripe:checkout:<id>` or
  `stripe:invoice:<id>`). The ledger row, balance and purchase record are saved in one transaction.
- **Order doesn't matter.** Subscriptions and invoices are read fresh from Stripe, not from the event's copy.
- **Repeats are skipped.** `stripeEvents` has one row per event; one that failed runs again when Stripe retries.
- **Unknown price.** On a subscription bought in the app the webhook fails, so Stripe retries until the price
  settings are fixed. A subscription made by hand in the Dashboard is left alone.
- Refunds and disputes don't change credits yet (step 5 of the Stripe plan in `docs/plans/todo.md`).

### Charge and refund credits

Trigger: another feature calls `BillingRepository.deductCredits` / `addCredits`.

- Every balance change writes a `creditUsageRecords` row with a reason from `CREDIT_USAGE_REASONS`
  (`billing.schema.ts`). Spend rows also carry activity, team, project, actor and per-model lines.
- A deduct that would take the balance below zero fails and writes no row. Callers turn that into
  `InsufficientCreditsError`.
- Credit prices are in `credit-costs.ts`. Storage over the plan allowance is charged by
  `tryChargeStorageOverage` (`storage-overage.ts`), called from golden datasets.
- Auto top-off: when a deduct leaves the balance at or below the configured threshold, the repository adds the
  configured pack's credits (`tryAutoTopOff`). Settings are saved with `PUT billing/auto-top-off`. The pack is
  added with no payment, so top-off runs (and can be turned on) only where simulated payments are on; turning it
  off always works.

### Admin grant and mock purchases

- `POST /api/admin/billing/[orgId]/credits` (superadmin) adds a positive integer amount with reason
  `admin_grant` and writes a commerce event. `GET .../commerce-events` lists the commercial history.
- `POST billing/mock-purchase` and `POST billing/mock-change-plan` (org admin) simulate a pack purchase or plan
  change without payment, for development and demos. They run only when simulated payments are on
  (`BILLING_MOCK_PAYMENTS`, see Config); otherwise they return 403 `MOCK_PAYMENTS_DISABLED` and the billing page
  (`pages/app/settings/billing.astro`) hides the mock forms and auto top-off. There is no Stripe checkout page
  yet, so with simulated payments off, plans and credits change only through a superadmin.

### Drift add-on

`POST billing/add-ons/drift/enable` adds the drift subscription item; `POST billing/add-ons/drift/cancel`
schedules removal at period end. Drift itself is gated by the `enableDriftMonitoring` release flag; see
[Drift](drift.md).

### Limit enforcement

Create paths read limits from `effectiveOrgLimits` (`org-limits.ts`: plan defaults plus any per-org override on
the billing account):

- Projects: `checkProjectLimit` in `lib/modules/projects/project.service.ts`.
- Golden datasets: `lib/features/golden-datasets/workflows/datasets/golden-dataset.service.ts`.
- Seats: `checkSeatLimit` in `lib/modules/membership/membership.service.ts` and
  `lib/modules/invites/invite.service.ts` (reads the billing account's stored `limits.maxSeats`).
- Benchmarks per month: `checkBenchmarkLimit` in the benchmark service.

## Access

| Check | Routes | Enforced by |
| --- | --- | --- |
| `billing.view` | `GET billing`, `credits`, `plans`, `credit-packs`, `spend` | `requirePermission` in `pages/api/orgs/[orgId]/billing/` |
| `billing.manage` | `POST billing`, `checkout`, `portal`, `subscription/*`, `add-ons/drift/*` | same |
| Org admin | `mock-purchase`, `mock-change-plan`, `auto-top-off` | `requireOrgAdmin` |
| Stripe signature | `/api/webhooks/stripe` | `constructWebhookEvent` in `stripe.ts` |
| Superadmin | `pages/api/admin/billing/` | `requireSuperadmin` |

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `billingAccounts` | write | Plan, limits override, usage, credit balance, Stripe ids, drift add-on, auto top-off |
| `creditUsageRecords` | write | Signed ledger rows with reason, references and spend attribution |
| `billingCommerceEvents` | write | Purchases, plan changes, grants, renewals, payment status |
| `stripeEvents` | write | One row per webhook event: type, status, attempts, error |
| `organizations` | write `plan` | Plan label is kept in sync on plan change |

## Config and flags

Env vars, read in `src/lib/config.ts`:

| Key | Effect when unset |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe calls fail |
| `STRIPE_WEBHOOK_SECRET` | Webhooks are rejected |
| `STRIPE_PRICE_STARTER_MONTHLY`, `STRIPE_PRICE_GROWTH_MONTHLY`, `STRIPE_PRICE_BUSINESS_MONTHLY` | That plan cannot be bought self-serve (legacy `STRIPE_PRICE_TEAM_MONTHLY` / `STRIPE_PRICE_PLATFORM_MONTHLY` still read) |
| `STRIPE_PRICE_CREDITS_20K`, `STRIPE_PRICE_CREDITS_120K`, `STRIPE_PRICE_CREDITS_300K` | That pack is not offered (legacy `_100` / `_500` / `_2000` names still read) |
| `STRIPE_PRICE_DRIFT_ADDON_MONTHLY` | Drift add-on checkout is unavailable |
| `BILLING_MOCK_PAYMENTS` | Simulated purchases, plan changes and auto top-off are on outside production and off in production (`mockPayments` in `lib/config.ts`, checked by `lib/features/billing/workflows/accounts/mock-payments.ts`). `true` turns them on in production; use it only on a demo deployment |

Credit packs are defined in `stripe.ts` (20k, 120k, 300k credits); mock packs mirror them in `mock-credit-packs.ts`.

## Operations

- Trigger: billing admins in the app; Stripe webhooks; superadmin grants from admin billing.
- Renewals arrive as `invoice.paid` webhooks. There is no in-app invoicing cron.
- Failures: a webhook that fails the signature check is not applied. A failed deduct writes nothing. Commerce
  events keep the payment status Stripe reported.
- Where to look: `billingCommerceEvents` for purchase history, `creditUsageRecords` for the ledger.
  Runbook: [billing and credits](../runbooks/09-billing-and-credits.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/billing/workflows/accounts/billing.service.ts` | Account, plan change, credits, drift reconcile |
| `lib/features/billing/workflows/accounts/billing.repository.ts` | Balance, ledger, auto top-off |
| `lib/features/billing/workflows/accounts/billing.schema.ts` | Account and ledger types, reasons |
| `lib/features/billing/workflows/accounts/stripe.ts` | Stripe client, plans, packs, checkout, portal, plan changes |
| `lib/features/billing/workflows/accounts/stripe-webhooks.ts` | What each Stripe event does |
| `lib/features/billing/workflows/accounts/stripe-event.repository.ts` | `stripeEvents`, the webhook log |
| `lib/features/billing/workflows/accounts/plan-config.ts` | Plan limits and monthly credits |
| `lib/features/billing/workflows/accounts/org-limits.ts` | `effectiveOrgLimits` |
| `lib/features/billing/workflows/accounts/credit-costs.ts` | Credit prices |
| `lib/features/billing/workflows/accounts/commerce-event.repository.ts` | `billingCommerceEvents` |
| `pages/api/orgs/[orgId]/billing/` | Tenant routes |
| `pages/api/admin/billing/` | Superadmin routes |
| `pages/api/webhooks/stripe.ts` | Webhook route |

## Not built

- Invoice list API (Stripe portal only) and a cross-org admin billing dashboard.
- Soft-limit warnings at 80%; limits block at 100%.
- Usage-warning notifications.

## Open work

- Decide whether to charge for worker time, using measured per-sample worker time from real runs. Launch does
  not bill it. Background: [production pricing review (2026-10-21)](../archive/design-notes/2026-10-21-production-pricing.md).
