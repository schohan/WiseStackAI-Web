# Runbook: Billing and credits

## What and when

Every paid action spends credits from one balance per org. Credits come from the plan allowance, credit packs, auto top-off or a superadmin. Viewing needs `billing.view`; changing the plan or buying needs `billing.manage`. Plans and payments go through Stripe.

Open **Account → Billing & credits** in the top-right header to check the current organization's balance and open Billing. **Settings → Billing** also opens the billing page. Every member sees the balance in the account menu, and a badge in the header when credits are low; it updates within a minute.

## Code path

1. One ledger: `BillingService` in `src/lib/features/billing/workflows/accounts/billing.service.ts`.
   - `deductCredits` lowers the balance and writes the ledger row in one transaction, only if enough is left; otherwise it throws `InsufficientCreditsError`. A monthly limit that doesn't cover the charge throws `CreditLimitReachedError`.
   - `addCredits` adds credits.
   - Every change writes one `creditUsageRecords` row.
2. Costs: `src/lib/features/billing/workflows/accounts/credit-costs.ts`. Plans and limits: `src/lib/features/billing/workflows/accounts/plan-config.ts` and `src/lib/features/billing/workflows/accounts/plan-tiers.ts`.
3. Effective limits are plan defaults plus any per-org override on the billing account: `effectiveOrgLimits` in `src/lib/features/billing/workflows/accounts/org-limits.ts`. Projects and datasets check these.
4. Org UI: `src/pages/app/settings/billing.astro` → `src/pages/api/orgs/[orgId]/billing/index.ts`, `checkout.ts`, `credit-packs.ts`, `auto-top-off.ts` and `portal.ts` in the same folder.
5. Stripe: checkout or the portal sends the user to Stripe. Stripe calls `src/pages/api/webhooks/stripe.ts`, and `src/lib/features/billing/workflows/accounts/stripe-webhooks.ts` handles `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`, `subscription_schedule.updated`, `subscription_schedule.released`, `invoice.paid`, `invoice.payment_failed`, `payment_intent.succeeded`, `refund.created`, `refund.updated`, `refund.failed`, `charge.dispute.created` and `charge.dispute.closed`. Select exactly these on the webhook endpoint. Plan credits come only from `invoice.paid`, once per invoice.
6. Superadmin adjustment: `src/pages/api/admin/billing/[orgId]/credits.ts` (POST `{mode, amount, reason}`; `mode` is `add`, `subtract` or `set`; the reason is required). `BillingService.adjustCredits` saves the balance, ledger row (`admin_grant` for an increase, `adjustment` for a decrease), purchase history and audit entry (`billing.credit_adjust`) together. An adjustment can't take the balance below 0 (one that a refund left below 0 can still be raised), and never starts an auto top-off itself; the next paid run or sign-in can. Plan change: `PUT src/pages/api/admin/billing/[orgId].ts` (`{plan}`). Both are on the tenant page in Platform Ops.
7. Simulated payments: `src/pages/api/orgs/[orgId]/billing/mock-purchase.ts` and `mock-change-plan.ts` add credits or change the plan with no payment, and auto top-off adds a pack with no payment. All three run only when `BILLING_MOCK_PAYMENTS` allows it (when unset: on outside production unless `STRIPE_SECRET_KEY` is set, off in production; `src/lib/features/billing/workflows/accounts/mock-payments.ts`).
8. Auto top-off with Stripe: a deduct or a member signing in with a low balance queues an `auto_top_off` job, one at a time per organization, and the **worker** charges the saved card (`src/lib/features/billing/workflows/accounts/auto-top-off.ts`). Without a running worker nothing is charged.
9. Low credits: the deduct that takes the balance to 25% or 10% of the plan's monthly credits (of 1,000 on Free and Enterprise) notifies people with `billing.manage`, at most once a day for each level, unless auto top-off will add credits (`src/lib/features/billing/workflows/accounts/low-credit-alert.ts`).
10. Monthly credit limits: organization admins set them by role, project and person in **Settings → Credit limits** (`src/pages/api/orgs/[orgId]/billing/limits.ts`). Each charge checks them against this month's ledger rows (`src/lib/features/billing/workflows/accounts/credit-limits.ts`). Months are UTC. Members ask for more (`src/lib/features/billing/workflows/accounts/credit-requests.ts`); an approval raises the limit until the month ends.
11. AI generation limits (per-generation cap, monthly budget) sit on top of the balance; see 07.

## Data

| Collection | Notes |
| --- | --- |
| `billingAccounts` | `plan`, `creditBalance`, `limits` (per-org overrides), Stripe ids, `creditAlerts` (when each low-credit notice was last sent) |
| `creditLimits` | One row for each limit: `scope` (`role`, `project`, `user`), `targetId`, `monthlyCredits` (null: no limit for that person) |
| `creditRequests` | Members' requests: `scope`, `targetId`, `amount`, `month`, `status`, `approvedCredits` |
| `creditUsageRecords` | `amount` (negative = spend), `reason`, `createdAt`; the source of truth |
| `billingCommerceEvents` | Purchases, plan changes, failed payments and superadmin adjustments (`creditsAdded` is negative when credits were taken away) |
| `stripeEvents` | Every webhook event received: `status` (`processed` or `failed`), `attempts`, `error` |

Credits a payment bought carry a unique `grantKey` on their ledger row, such as `stripe:invoice:in_123`.

Ledger reasons: `plan_allowance`, `monthly_allowance`, `top_up`, `admin_grant`, `refund`, `adjustment`, `benchmark_run`, `quick_compare`, `quick_prompt`, `golden_synthesis`, `drift_monitor`, `quality_analysis`, `safety_analysis`, `storage_overage`, `archive`, `payment_refund`, `payment_dispute`. A negative `adjustment` is a superadmin taking credits away: spend reports subtract it from credits added and don't count it as spend. Nothing writes `drift_monitor`, `quality_analysis` or `safety_analysis` today (drift scans are free; see 13).

## Settings

`STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`; `FREE_SEED_CREDITS` (1,000). Prices and credits are in `src/lib/features/billing/workflows/accounts/catalog.ts`. Old `STRIPE_PRICE_*` settings are no longer read; delete them.

## Set up Stripe, or change a price

`pnpm stripe:sync` creates or updates the products, prices, customer portal settings and webhook in the account your key belongs to. It is safe to run again, and `--dry-run` only lists what would change.

**Sandbox, on a laptop**

1. In Stripe, create a sandbox and copy its secret key (`sk_test_…`) to `STRIPE_SECRET_KEY` in `.env`.
2. Run `pnpm stripe:sync`.
3. Run `stripe listen --all-snapshot --forward-to localhost:4321/api/webhooks/stripe` (Stripe CLI), and put the `whsec_…` it prints in `STRIPE_WEBHOOK_SECRET`. Leave it running while you test, and restart `pnpm dev`.
4. Make sure `BILLING_MOCK_PAYMENTS` isn't `true` in `.env`; that setting wins over the key. Settings → Billing then sells through Stripe. Pay with card `4242 4242 4242 4242`, any future date and any CVC.
5. To try auto top-off, also run `pnpm dev:worker`. Card `4000 0000 0000 0341` saves but is declined when charged, which shows the pause. Cards issued in India, such as `4000 0035 6000 0008`, can buy packs but not auto top-off.

**Staging or production**

1. Run it from a shell that has that environment's key: `pnpm stripe:sync --url https://<domain>`. For a live key add `--live`; it lists the changes and asks you to type `live`.
2. Set the `STRIPE_WEBHOOK_SECRET` it prints, and restart.
3. Run it again after an update that adds webhook events, or Stripe won't send them.

**Go live**

First, `pnpm stripe:check` must pass and the checks by hand must be done ([runbook 28](28-check-payments.md)).

The same build runs in both; only `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` differ.

1. In Stripe, activate the account: business details, bank account, branding and the name shown on card statements.
2. In the live Dashboard, turn on receipts, emails for failed payments, and payment retries that cancel the subscription after the last one.
3. Decide on sales tax or VAT. The app doesn't add tax yet.
4. From a shell with the live key: `pnpm stripe:sync --live --url https://<domain>`. Check the list it shows, then type `live`.
5. In production's `control.env` set `ENVIRONMENT=production` (the deploy scripts do), `STRIPE_SECRET_KEY` and the `STRIPE_WEBHOOK_SECRET` it printed. Leave `BILLING_MOCK_PAYMENTS` out. Restart. The app refuses to start with a sandbox key, or without the webhook secret.
6. Buy the $25 pack with a real card, check the credits arrive, then refund it from Platform Ops.

Use a separate database: customers and subscriptions from the sandbox don't exist in live mode.

**Stop selling for a while:** set `BILLING_CHECKOUT_ENABLED=false` and restart web and worker. Billing says new purchases are paused. Plans still renew, and refunds and cancellations still work.

**Suspending an organization** stops its auto top-off, but Stripe keeps billing its plan. Cancel the subscription in Stripe too if it shouldn't be charged.

**Change a price or credit amount**

1. Edit `catalog.ts`, then run `pnpm stripe:sync` against each account around the time you deploy. Until both are done, checkout refuses to open rather than charge the wrong amount.
2. Stripe prices can't be edited, so the command makes a new one and archives the old. Current subscribers keep paying the old price, but get the plan's new credit amount.

## Test it

- Unit: `npx vitest run src/test/modules/billing src/lib/features/billing`.
- Against a real Stripe sandbox: `pnpm stripe:check` ([runbook 28](28-check-payments.md)).
- E2E: `pnpm test:e2e purchase-upgrade.spec.ts finance-user.spec.ts`.
- Manual: as an org admin, buy a pack (simulated or in a sandbox), then check that `creditUsageRecords` has a `top_up` row and the balance went up by the same amount.

## Debug it

- Does the balance match the ledger? Compare `db.billingAccounts.findOne({organizationId: O}).creditBalance` with:

```js
db.creditUsageRecords.aggregate([{$match: {organizationId: O}}, {$group: {_id: null, sum: {$sum: "$amount"}}}])
```

- Webhook problems: Admin → Billing → org → commerce events, the Stripe dashboard's delivery log, and:

```js
db.stripeEvents.find({ status: "failed" }).sort({ updatedAt: -1 })
```

- Did a payment add its credits? `db.creditUsageRecords.findOne({ grantKey: "stripe:invoice:<in_…>" })`, `"stripe:checkout:<cs_…>"` for a pack, or `"stripe:payment:<pi_…>"` for an auto top-off.
- What the log says about one purchase, in order: `Stripe checkout started`, `Stripe webhook received`, `Credits added for a payment`. On a laptop: `grep -i "stripe\|credits added" logs/control-plane.log | tail`.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Insufficient credits…" | Balance below the cost | Top up, or a superadmin adds credits |
| "Monthly credit limit reached…", or `CREDIT_LIMIT_REACHED` | The person or project used their month's credits, or the run needs more than is left | An organization admin raises the limit in **Settings → Credit limits**, or wait for the first of the month (UTC) |
| A member asked for credits and nobody answered | No active organization admin, or they muted "Someone asks for more credits" | **Settings → Credit limits → Requests** lists every open one. One about a limit ends with its month; the member can ask again |
| A scheduled benchmark or watch stopped at a limit | It counts toward the person who set it up | Raise that person's limit. It runs again at its next time |
| Someone with a role limit isn't limited | They are an organization admin, have another role with no limit, or have their own limit | **Settings → Credit limits → By person** shows what applies and why |
| Paid, but the plan didn't change | Webhook rejected (wrong `STRIPE_WEBHOOK_SECRET`) | Fix the secret; resend the event from Stripe |
| Paid, but no credits; `stripeEvents` says "No plan matches the Stripe product" | The plan was removed from `catalog.ts` while people subscribe to it | Put it back and deploy; Stripe retries by itself for up to 3 days, or resend the event |
| Log says "two live Stripe subscriptions" | The customer finished two checkouts | Cancel and refund one in Stripe |
| Upgrade says the payment didn't go through | Card declined, or the bank wants approval | The customer pays the linked invoice; the plan changes then |
| Checkout fails; the log says "Run `pnpm stripe:sync`" | Stripe's price is missing or differs from the catalog | Run it for that account |
| Log says "no Stripe webhook has arrived" | On a laptop `stripe listen` isn't running, is signed in to another Stripe account or sandbox than `STRIPE_SECRET_KEY`, or forwards to the wrong port. On a server the webhook address is wrong | Run it with `--api-key` and the same key. Purchases still get their credits; renewals don't until it works |
| Log says "Stripe webhook refused" | `STRIPE_WEBHOOK_SECRET` belongs to another webhook. `stripe listen` prints its own | Set the right one and restart |
| Billing says the payment is still being processed | A bank payment that takes days, or Stripe can't be reached | Look for "Could not confirm a purchase with Stripe" in the log. Opening Billing again checks once more |
| The balance is below zero | A refund or dispute took back credits that were already used | Expected. Buying credits, or **Adjust credits** → **Add** or **Set to**, brings it back |
| "New purchases are paused" (503 `SELLING_PAUSED`) | `BILLING_CHECKOUT_ENABLED=false` | Remove it and restart |
| Startup or the log says the key is a sandbox or live key | The key doesn't fit `ENVIRONMENT` | Use a live key in production only |
| "Stripe is not configured" | No `STRIPE_SECRET_KEY` | Set it, or use the mock purchase in development |
| 403 `MOCK_PAYMENTS_DISABLED`; no buy or plan forms on Billing | Simulated payments are off and Stripe isn't set up | Set up Stripe. On a demo deployment, set `BILLING_MOCK_PAYMENTS=true` |
| Auto top-off never fires | No worker is running, or Billing shows it paused or at its monthly limit | Start the worker; or turn it on again or raise the limit on Billing |
| The log says "auto top-off waits: an earlier charge isn't settled yet" | A charge has no outcome yet, so another could buy the pack twice | Expected. The next paid run or sign-in checks again |
| Auto top-off paused because the payment service refused the charge | Stripe rejected the request, not the card | Read "Stripe refused an auto top-off" in the worker's log for Stripe's reason |
| Auto top-off paused | The card was declined, the bank wants approval, the card was removed, or a purchase was refunded or disputed | A billing admin turns it on again on Billing, with that card or another |
| A member gets 403 on `billing/credits` or can't open Billing | Lacks `billing.view` | Expected; every member sees the balance in the account menu (`billing/balance`) |
| No low-credit notice arrived | Auto top-off is on and working, the same level was sent in the last 24 hours, the balance dropped through a refund or a correction, or the person muted it | Check `billingAccounts.creditAlerts` and the person's notification settings. If the log says "low credit notice not sent", fix that error |
| Need a custom limit for one org | There is no UI or API for overrides | Set `billingAccounts.limits.<key>` in the database (gap) |

## Invoice a customer

**The app doesn't make or send invoices.** Stripe does: it creates the invoice, emails it, takes payment, and keeps the PDF. The app keeps each organization's plan and credit balance, and records what happened (commerce events, the credit ledger) when Stripe reports a payment.

Which way to invoice depends on how the customer pays:

| Customer | Who makes the invoice | What you do |
| --- | --- | --- |
| Self-serve card subscription (starter, growth) | Stripe, every month, automatically | Turn on emailed invoices and receipts in Stripe once. Nothing per customer |
| Self-serve credit pack | Nobody; Stripe emails a receipt if you turn that on | Nothing |
| Enterprise, or anyone paying by bank transfer or on terms | **You**, in the Stripe Dashboard | Steps below |

Needs: access to the Stripe account (test mode for staging, live mode for production), and a superadmin account in the app.

### Once: let Stripe email invoices

In the Stripe Dashboard:

1. **Settings → Billing → Invoices**: your company name, address, tax id, logo, invoice number prefix, default payment terms and footer.
2. **Settings → Customer emails**: turn on *Successful payments* (receipts), *Finalized invoices* and *Upcoming renewals*.
3. **Settings → Tax** (Stripe Tax) if you charge sales tax or VAT.
4. **Settings → Billing → Customer portal**: let customers download invoices and update their card. In the app, org admins reach the portal from their billing page (`POST /api/orgs/<org-id>/billing/portal`).

### Invoice an enterprise customer

1. **Work out what to charge.** For usage-based terms, export their usage for the period: Platform Ops → Spend (`/app/admin/spend`) or the organization's Spend page shows where credits went; the organization's reports download as CSV ([runbook 10](10-reporting-and-maintenance.md)). Keep what you used with your records.
2. **Find or create the Stripe customer.** If the organization paid by card before, its billing account has a `stripeCustomerId`:

   ```js
   // deploy/ops shell production mongo
   db.billingAccounts.findOne({ organizationId: ObjectId("<org-id>") }, { stripeCustomerId: 1, plan: 1, creditBalance: 1 })
   ```

   Otherwise Stripe Dashboard → Customers → **Add customer**, with the billing contact's email. Put the org id in the customer's metadata as `organizationId`, so the two can be matched later.
3. **Create the invoice.** Stripe Dashboard → Invoices → **Create invoice** → the customer:
   - add one line per item (for example "Enterprise plan, January 2027" and "Additional benchmark credits, 50,000");
   - set the payment terms: *Request payment* with a due date for a bank transfer, or *Autocharge* for a card on file;
   - add a memo naming the organization and the period.
4. **Review and send.** *Review invoice* → **Send invoice**. Stripe finalizes it, emails it with a PDF and a payment link, and sends reminders if you turned them on. To email it yourself, download the PDF from the invoice page.
5. **Give them what they paid for** in the app, when you've agreed (on sending, or once paid):
   - **Plan:** Platform Ops → Tenants → the organization → Edit tenant → **Plan** → `enterprise` (or `PUT /api/admin/billing/<org-id>` with `{"plan": "enterprise"}`).
   - **Credits:** the organization's Billing tab → **Adjust credits** → **Add**, with the amount and the Stripe invoice number as the **Reason** (or `POST /api/admin/billing/<org-id>/credits` with `{"mode": "add", "amount": 50000, "reason": "INV-0042"}`). The change goes on the credit ledger and in the audit log with your reason.

   The app doesn't hear about invoices made in the Dashboard: Stripe's `invoice.paid` webhook adds credits automatically only for self-serve subscriptions and credit packs. Grant manual invoices' credits yourself, once.
6. **Check:** the organization's Billing tab shows the plan and new balance. Stripe → the invoice shows *Paid* once they pay. If they don't, Stripe marks it *Past due*: decide whether to [suspend the organization](12-org-suspension-and-deletion.md#suspend-or-reactivate).

### Resend, correct or refund

- **Refund a card purchase:** Platform Ops → Tenants → the organization → Billing → Purchase history → **Refund**. It suggests the unused part, takes back that share of the credits, pauses auto top-off, and can end a plan at the same time. Policy: unused pack credits for 14 days; plan months only at your discretion. A refund made in the Stripe Dashboard takes back credits too.
- **Dispute:** the credits are held and superadmins get an email. Answer it in the Stripe Dashboard before its deadline. If you win, the credits return. A disputed payment can't be refunded.

Invoices, in the Stripe Dashboard:

- **Resend:** the invoice → *Send invoice* again (or copy its payment link).
- **Correct an unpaid invoice:** *Void* it and create a new one. **A paid one:** issue a *Credit note*.
- **Refund a manual invoice:** the payment → *Refund*. The app doesn't know manual invoices, so take back credits you granted with **Adjust credits** → **Subtract** on the organization's Billing tab.

### Check self-serve billing works

On staging, with Stripe test keys:

- the Stripe webhook endpoint for `https://<domain>/api/webhooks/stripe` shows recent deliveries succeeding (Developers → Webhooks);
- after a test subscription renews (use a Stripe test clock), the organization's commerce events (`GET /api/admin/billing/<org-id>/commerce-events`) show the payment and the monthly credits, and Stripe emailed the invoice.

More on Stripe, plans and price ids: [billing feature doc](../features/billing.md).

### Gaps

- **No in-app invoices or receipts.** Organization admins see their plan, balance and ledger, and reach Stripe's portal for invoices.
- **Manual invoices aren't linked to the app.** Paying a Dashboard invoice doesn't add credits.
- **Credit packs have a receipt, not an invoice,** so they aren't in the invoice list on Stripe's portal page.

These are recorded in `docs/plans/todo.md`.

## Undo

Platform Ops → Tenants → the organization → Billing → **Adjust credits**:

- **Credits charged by mistake:** **Add** them back.
- **A wrong grant:** **Subtract** it. If some is already spent, you can take away only what is left.
- **An exact balance:** **Set to**. This overrides anything spent since you opened the page, so prefer Add or Subtract while the organization is running things.

Each needs a reason. To see who changed what, open the Tenant audit page: the entry has the balance before and after and the reason. To undo an adjustment, make the opposite one.

Never edit `creditBalance` without a matching ledger row.
