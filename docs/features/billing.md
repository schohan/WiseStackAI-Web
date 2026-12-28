# Feature: Billing

## Purpose

Tracks each organization's plan, Stripe subscription, credit balance and credit ledger, and enforces plan limits.
Other features charge and refund credits through this ledger.

Non-goals:

- Spend reports over the ledger are [Spend](spend.md). Cost projections and guardrails are [FinOps](finops.md).
- Benchmarks, golden synthesis and quick compare decide what to charge; billing only stores the balance and ledger.
- Invoices are shown in the Stripe customer portal; there is no invoice API.

Plans are `free | starter | growth | enterprise`. The type also allows `business`, but it is an old id read as `growth` (like `team` → `starter` and `platform` → `growth`). Prices and credits of
plans and packs are in one file, `lib/features/billing/workflows/accounts/catalog.ts`: 1 credit costs 1¢. Project
limits are in `plan-config.ts` (`PLAN_TIER_CONFIG`, `PLAN_PROJECT_LIMITS`). They are not restated here.

## Workflows

### Read the account

Trigger: a member with `billing.view` opens Settings → Billing.

- `GET billing` returns plan, limits, project count, balance, auto top-off settings and the subscription's renewal date and
  planned changes.
- `GET billing/credits` returns the balance and, optionally, paginated ledger history.
- `GET billing/plans` and `GET billing/credit-packs` list what can be bought.
- `GET billing/purchases` lists purchases, plan payments and changes for customers, without the notes superadmins
  see. Checkouts that were never paid are left out. With `?key=` it returns the state of one purchase.
- `POST billing` (`billing.manage`) creates the billing account if it is missing (`ensureBillingAccount`).

### Show the balance to everyone

Trigger: any page of the app. Every member spends from the one balance, so every member sees it.

- `GET billing/balance?projectId=` returns `{ balance, level, available, person, project, canManage, canRequest, requested }`. `person` and
  `project` are the monthly limits that apply to the caller (below), and `available` is the most they can spend now. A
  project they can't open is left out. `credit-level.ts` sets the level:
  `low` at 25% of the plan's monthly credits, `very_low` at 10%, `out` at zero or below. Free and Enterprise have no monthly
  credits, so they are measured against 1,000.
- `credit-balance-events.ts` keeps one shared balance per page. It reads it again every minute while the tab is visible,
  when someone returns to the tab or opens the account menu, and when a page calls `refreshCreditBalance()`. Call
  that wherever a page starts or finishes paid work; use `watchCreditBalance()` to show the balance.
- The header shows **Credits low** or **Out of credits** (`CreditStatus.svelte`) only when it applies. The account menu always
  shows the balance and the person's own limit (`CreditBalance.svelte`).
- Pages that spend pass their project to `watchCreditBalance()` and explain a shortfall with `creditShortfallText()`
  (`credit-limit-view.ts`) and `CreditAction.svelte`.

### Buy, change plan, cancel

Trigger: a member with `billing.manage`, on the billing page (`CreditPackPicker.svelte`, `PlanPicker.svelte`). Any
plan can buy packs. `plan-actions.ts` decides which button each plan gets.

1. `POST billing/checkout` opens a Stripe Checkout session: `subscription` mode for a plan, one-time for a
   credit pack. The browser sends only a `plan` or `packId`; the server looks up the price and credits. An
   organization that already has a subscription gets 409 `SUBSCRIPTION_EXISTS`.
   Stripe sends the buyer back with `?purchase=<key>`; the page asks `GET billing/purchases` until the webhook
   has recorded the payment, then shows the new balance.
2. `POST billing/subscription/change-plan` moves an existing subscription to another paid plan. For a higher one
   the full new price is charged now and the billing month restarts today, with no proration, because a full month of credits
   follows. The plan changes only once that payment succeeds; if the card is declined the route returns
   `payment_required` with a link to pay the invoice. A lower plan starts at the
   next renewal, through a Stripe subscription schedule (`scheduleDowngrade`); `scheduledPlan` on the billing
   account shows it. Both are refused while a payment is overdue or a cancellation is planned.
3. `POST billing/subscription/cancel` sets cancel at period end; `POST billing/subscription/reactivate` drops a
   planned cancellation or move to a lower plan. Any other change also takes the subscription off its schedule
   first, or the schedule would undo it later.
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
| `checkout.session.completed` for a saved card | Makes it the default card and turns on the auto top-off that was waiting for it |
| `payment_intent.succeeded` | Adds an auto top-off's credits if the worker stopped before it could. Other payments are ignored |
| `customer.subscription.created` / `updated` / `deleted` | Makes plan, status, period end and cancellation match Stripe. Adds no credits. Ended means `free` and `cancelled`; out of retries means `free` and `past_due` until paid |
| `subscription_schedule.updated` / `released` | Syncs the subscription, so a planned lower plan shows or clears |
| `invoice.paid` | First month, renewal or upgrade: adds that month's credits (`monthly_allowance`), then syncs the subscription. A prorated line adds none |
| `refund.created` / `updated` / `failed`, `charge.dispute.created` / `closed` | Makes the purchase's credits match the payment's refunds and disputes (below) |
| `invoice.payment_failed` | Records the failed payment and syncs the subscription (`past_due` while Stripe retries) |

Rules the handlers keep:

- **Credits once per payment.** Each paid grant has a unique `grantKey` (`stripe:checkout:<id>`,
  `stripe:invoice:<id>` or `stripe:payment:<id>`). The ledger row, balance and purchase record are saved in one transaction.
- **Order doesn't matter.** Subscriptions and invoices are read fresh from Stripe, not from the event's copy.
- **Repeats are skipped.** `stripeEvents` has one row per event; one that failed runs again when Stripe retries.
- **A missing webhook doesn't cost the buyer.** The billing page asks Stripe itself (`POST billing/confirm`,
  `stripe-confirm.ts`) 6 seconds after a buyer returns, and on each visit for purchases of the last 3 days that are
  still waiting. It does the same work as the webhook and logs a warning. Renewals still need webhooks.
- **Unknown product.** On a subscription bought in the app the webhook fails, so Stripe retries until the catalog
  has it again. A subscription made by hand in the Dashboard is left alone.

### Refunds and disputes

Trigger: a superadmin's **Refund** button, the Stripe Dashboard, or a customer's bank. `stripe-reversals.ts` reads
the payment's refunds and disputes from Stripe and makes the purchase's credits match, so order and repeats don't matter.

- A refund takes back the same share of the credits (`payment_refund`) and pauses auto top-off first, so the lower
  balance can't charge the card again. One that fails gives the credits back; auto top-off stays paused.
- An open or lost dispute holds the credits (`payment_dispute`), pauses auto top-off and emails superadmins once. A won
  dispute returns the credits. Early warnings from the bank change nothing.
- The balance can go below zero when the credits were already used. Runs then wait until more are bought.
- What was refunded, taken back or disputed is saved on the purchase (`reversal` in `billingCommerceEvents`) and shown
  in both purchase histories. Spend reports don't count it as spending.
- `GET /api/admin/billing/[orgId]/refunds?purchase=` suggests the unused part. `POST` refunds up to the full amount and
  can end the plan now. Refunding a plan month doesn't end the plan by itself.

### Charge and refund credits

Trigger: another feature calls `BillingRepository.deductCredits` / `addCredits`.

- Every balance change writes a `creditUsageRecords` row with a reason from `CREDIT_USAGE_REASONS`
  (`billing.schema.ts`). Spend rows also carry activity, team, project, actor and per-model lines.
- A deduct lowers the balance and writes its row in one transaction. One that would take the balance below zero fails
  and writes no row. Callers turn that into `InsufficientCreditsError`.
- Routes answer both that and `CreditLimitReachedError` with `creditRefusal(err)` (`credit-refusal.ts`): 402 with
  `INSUFFICIENT_CREDITS` or `CREDIT_LIMIT_REACHED`.
- Credit prices are in `credit-costs.ts`. Storage over the plan allowance is charged by
  `tryChargeStorageOverage` (`storage-overage.ts`), called from golden datasets.
- A deduct that takes the balance to a lower level tells billing admins (low-credit notices, below).
- A deduct that leaves the balance at or below the auto top-off threshold starts a top-off (`topOffIfLow`, below).

### Monthly credit limits

Trigger: an organization admin sets one in Settings → Credit limits (`CreditLimitsView.svelte`, `GET`/`PUT billing/limits`).
Without any limit, a charge only checks the balance.

- A **role** limit is for each person with the role, a **project** limit for everyone in the project together, and a
  **person** limit replaces their roles' (null means no limit). With several roles that can spend, the highest counts,
  and one without a limit means none. People with `billing.manage` have no personal limit; project limits apply to them.
- `creditCapsFor()` (`credit-limits.ts`) finds the limits for a charge from its `createdBy` and `projectId`, so every
  charge must carry both. What was used this calendar month (UTC) is summed from the ledger inside the deduct's
  transaction. Two charges at once write the same account, so MongoDB retries one and it sees the other's spending.
- Scheduled benchmarks and answer watches count toward the person who set them up, and API keys toward the person who
  created them. A stopped schedule says why and tries again at its next time.
- Refunds go back to whoever was charged (`refundLedgerOptions`, `chargedTo()`), in the month they are made.
- Dataset drafting is charged when it is done, so `assertGenerationAffordable()` checks the limits before it starts.
- `credits.limit` tells a member at 80% and when a run is stopped, and billing admins about a project, once a month for
  each limit (`credit-limit-alert.ts`, `creditLimitNotices`).

### Members ask for credits

Trigger: **Request credits** (`CreditAction.svelte`, `RequestCreditsDialog.svelte`), in the account menu or beside a message
that credits stopped a run. Organization admins see **Add credits** or **Change the limit** there instead.

1. `POST billing/requests` saves an open `creditRequests` row for the person's limit, a project's, or the balance, and
   sends `credits.requested` in the app and by email to people with `billing.manage`. One can be open for each person and
   limit; a second answers 409 `ALREADY_REQUESTED`.
2. Admins answer in Settings → Credit limits (`CreditRequests.svelte`, `POST billing/requests/[requestId]`): approve an
   amount, or decline. A request about the balance is marked done after they buy credits; approving never charges a card.
   Each is answered once; a second answer gets 409 `NOT_OPEN`.
3. An approved request is the raise: `creditRaises()` adds this month's to the limit. Nothing has to be put back next
   month. An open request about a limit ends with its month.
4. The member gets `credits.request_decided` in the app and by email, and their page shows the new limit by itself.

### Low-credit notices

Trigger: the deduct that takes the balance to `low` or `very_low` (`low-credit-alert.ts`, called by `deductCredits`).

- Sends `credits.low` in the app and by email to people with `billing.manage`, with how many days credits last at last
  week's pace. A charge that uses everything sends the `very_low` one.
- Only the charge that crosses a level sends it, and each level at most once in 24 hours (`creditAlerts` on the account).
- Not sent while auto top-off will add credits. It is sent when top-off is paused or at its monthly limit.
- Refunds, disputes and superadmin corrections don't send it. A notice that fails is logged; the charge stands.

### Auto top-off

Trigger: the balance is at or below the threshold after a deduct, when a member of the organization signs in
(`auto-top-off-login.ts`, called when a session is created), or when auto top-off is turned on.

1. A billing admin picks a pack, a threshold and a monthly limit, and ticks an agreement that names the amounts.
   `PUT billing/auto-top-off` saves the settings with who agreed, when and to what words. The threshold must be below
   the pack's credits, so one pack is always enough.
2. With no saved card, Stripe's page collects one first; top-off turns on when Stripe confirms it. The card used is
   the customer's default, then the subscription's.
3. A low balance queues an `auto_top_off` job, at most one waiting or running per organization. The worker reads the
   balance, settings, suspension and month's spending again, then charges the card. The job id is Stripe's
   idempotency key and credits are added once per payment, so a retried job neither charges nor adds credits twice.
   If an earlier automatic charge has no saved outcome, the worker asks Stripe first: it adds the credits if that
   charge went through, and waits while it still might.
4. A declined card, a bank that wants approval, a missing card, a refund or a dispute **pauses** top-off until
   someone turns it on again. So does a card issued in India, whose rules need a mandate and a day's notice for every
   automatic charge, and any charge Stripe won't accept. Billing shows the reason. Network trouble is retried.
   A charge that would pass the monthly limit (UTC calendar month) is skipped. Both send
   `credits.auto_top_off_stopped` to people with `billing.manage`, the limit once a month.
5. When a charge adds credits, they get `credits.auto_top_off_added` in the app, once per payment.

Where simulated payments are on, the pack is added at once with no payment, card or job, and only while the balance
is still low.

### Admin adjustments and mock purchases

- `POST /api/admin/billing/[orgId]/credits` (superadmin) takes `{mode, amount, reason}`: `add`, `subtract` or
  `set` the balance, never taking it below 0 (refunds can; see above). The reason is required. The balance, ledger row (`admin_grant` up, `adjustment`
  down), commerce event (`admin_grant` or `admin_adjustment`) and audit entry (`billing.credit_adjust`) are saved in
  one transaction. It never starts an auto top-off. `GET .../commerce-events` lists the commercial history.
- `POST billing/mock-purchase` and `POST billing/mock-change-plan` (org admin) simulate a pack purchase or plan
  change without payment, for development and demos. They run only when simulated payments are on
  (`BILLING_MOCK_PAYMENTS`, see Config); otherwise they return 403 `MOCK_PAYMENTS_DISABLED` and the billing page
  (`pages/app/settings/billing.astro`) hides the mock forms. With Stripe
  set up the page sells through Stripe instead; with neither, plans and credits change only through a superadmin.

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
| `project.read` or `billing.view` | `GET billing/balance` | `requireAnyPermission` in `balance.ts` |
| Can spend (`SPENDING_PERMISSIONS`), without `billing.manage` | `POST billing/requests` | `requests/index.ts` |
| `billing.view` | `GET billing`, `credits`, `plans`, `credit-packs`, `purchases`, `spend` | `requirePermission` in `pages/api/orgs/[orgId]/billing/` |
| `billing.manage` | `POST billing`, `checkout`, `portal`, `subscription/*`, `auto-top-off`, `confirm`, `limits`, `requests/[requestId]` | same |
| Org admin | `mock-purchase`, `mock-change-plan` | `requireOrgAdmin` |
| Stripe signature | `/api/webhooks/stripe` | `constructWebhookEvent` in `stripe.ts` |
| Superadmin | `pages/api/admin/billing/` | `requireSuperadmin` |

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `billingAccounts` | write | Plan, limits override, usage, credit balance, Stripe ids, auto top-off, when low-credit notices were sent |
| `creditUsageRecords` | write | Signed ledger rows with reason, references and spend attribution |
| `creditLimits` | write | Monthly limits: `scope` (`role`, `project`, `user`), `targetId`, `monthlyCredits` |
| `creditRequests` | write | Requests for credits and their answers; approved ones raise a limit for their `month` |
| `creditLimitNotices` | write | Which limit notices were sent this month |
| `billingCommerceEvents` | write | Purchases, plan changes, grants, renewals, payment status |
| `stripeEvents` | write | One row per webhook event: type, status, attempts, error |
| `organizations` | write `plan` | Plan label is kept in sync on plan change |

## Config and flags

Env vars, read in `src/lib/config.ts`:

| Key | Effect when unset |
| --- | --- |
| `STRIPE_SECRET_KEY` | Stripe calls fail |
| `STRIPE_WEBHOOK_SECRET` | Webhooks are rejected |
| `BILLING_CHECKOUT_ENABLED` | On. `false` stops checkouts, upgrades and auto top-off (503 `SELLING_PAUSED`); renewals, refunds, cancellations and webhooks keep working |
| `ENVIRONMENT` | Live Stripe keys are refused. Only `production` may use one, and it refuses sandbox keys (`stripe-key.ts`, at startup and before any Stripe call) |
| `BILLING_MOCK_PAYMENTS` | Simulated purchases, plan changes and auto top-off are on outside production unless `STRIPE_SECRET_KEY` is set, and off in production (`mockPayments` in `lib/config.ts`, checked by `lib/features/billing/workflows/accounts/mock-payments.ts`). `true` turns them on in production; use it only on a demo deployment |

### Products and prices in Stripe

`pnpm stripe:sync` (`scripts/stripe-sync.ts`) makes a Stripe account match `catalog.ts`: products, prices, customer
portal settings and, with `--url`, the webhook. There are no price id settings. Checkout finds a price by its lookup
key (such as `credits_medium`), and webhooks recognize a plan by its product id (such as
`wisestackai_plan_starter_monthly`). Both are the same in the sandbox and in production. Checkout refuses to open
when Stripe's price is missing or differs from the catalog. Steps: [runbook 09](../runbooks/09-billing-and-credits.md#set-up-stripe-or-change-a-price).

## Operations

- Trigger: billing admins in the app; Stripe webhooks; superadmin adjustments from admin billing.
- Renewals arrive as `invoice.paid` webhooks. There is no in-app invoicing cron.
- Failures: a webhook that fails the signature check is not applied. A failed deduct writes nothing. Commerce
  events keep the payment status Stripe reported.
- Where to look: `billingCommerceEvents` for purchase history, `creditUsageRecords` for the ledger.
  Runbook: [billing and credits](../runbooks/09-billing-and-credits.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/billing/workflows/accounts/billing.service.ts` | Account, plan change, credits |
| `lib/features/billing/workflows/accounts/billing.repository.ts` | Balance, ledger, starts an auto top-off |
| `lib/features/billing/workflows/accounts/auto-top-off.ts` | Auto top-off: settings, card, charge, pause |
| `lib/features/billing/workflows/accounts/auto-top-off-settings.ts` | Its checks and agreement text, shared with the browser |
| `lib/features/billing/workflows/accounts/auto-top-off-queue.ts` / `auto-top-off-job.ts` | Its job |
| `lib/features/billing/workflows/accounts/auto-top-off-login.ts` | Checks a member's organizations at sign-in |
| `lib/features/billing/workflows/accounts/credit-limits.ts` | Monthly limits: which apply and what is used |
| `lib/features/billing/workflows/accounts/credit-requests.ts` | Asking for credits and answering |
| `lib/features/billing/workflows/accounts/credit-limit-settings.ts` | Reading and changing limits |
| `lib/features/billing/workflows/accounts/credit-level.ts` | How low a balance is |
| `lib/features/billing/workflows/accounts/credit-balance-events.ts` | The live balance in the browser |
| `lib/features/billing/workflows/accounts/low-credit-alert.ts` | Low-credit notices |
| `lib/features/billing/workflows/accounts/paid-credits.ts` | Adds a payment's credits once |
| `lib/features/billing/workflows/accounts/billing.schema.ts` | Account and ledger types, reasons |
| `lib/features/billing/workflows/accounts/catalog.ts` | Plans and packs: names, prices, credits |
| `lib/features/billing/workflows/accounts/stripe-sync.ts` | What `pnpm stripe:sync` changes in Stripe |
| `lib/features/billing/workflows/accounts/stripe-catalog.ts` | Finds the synced prices and portal settings |
| `lib/features/billing/workflows/accounts/stripe.ts` | Checkout, portal, plan changes |
| `lib/features/billing/workflows/accounts/stripe-webhooks.ts` | What each Stripe event does |
| `lib/features/billing/workflows/accounts/stripe-confirm.ts` | Asks Stripe about payments the webhook missed |
| `lib/features/billing/workflows/accounts/stripe-reversals.ts` | Refunds and disputes |
| `lib/features/billing/workflows/accounts/dispute-alert.ts` | Emails superadmins about a dispute |
| `lib/features/billing/workflows/accounts/stripe-event.repository.ts` | `stripeEvents`, the webhook log |
| `lib/features/billing/workflows/accounts/plan-actions.ts` | What the billing page offers for each plan |
| `lib/features/billing/workflows/accounts/billing-client.ts` | Billing calls made by the browser |
| `lib/features/billing/workflows/accounts/plan-config.ts` | Plan limits |
| `lib/features/billing/workflows/accounts/org-limits.ts` | `effectiveOrgLimits` |
| `lib/features/billing/workflows/accounts/credit-costs.ts` | Credit prices |
| `lib/features/billing/workflows/accounts/commerce-event.repository.ts` | `billingCommerceEvents` |
| `pages/api/orgs/[orgId]/billing/` | Tenant routes |
| `pages/api/admin/billing/` | Superadmin routes |
| `pages/api/webhooks/stripe.ts` | Webhook route |

## Not built

- Invoice list API (Stripe portal only) and a cross-org admin billing dashboard.
- Soft-limit warnings at 80%; limits block at 100%.
- Credit limits per team, or by day or week.

## Open work

- Decide whether to charge for worker time, using measured per-sample worker time from real runs. Launch does
  not bill it. Background: [production pricing review (2026-10-21)](../archive/design-notes/2026-10-21-production-pricing.md).
