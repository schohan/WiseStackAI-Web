# Playbook 08: Invoice a customer

**The app doesn't make or send invoices.** Stripe does: it creates the invoice, emails it, takes payment, and keeps the PDF. The app keeps each organization's plan and credit balance, and records what happened (commerce events, the credit ledger) when Stripe reports a payment.

Which way to invoice depends on how the customer pays:

| Customer | Who makes the invoice | What you do |
| --- | --- | --- |
| Self-serve card subscription (starter, growth) | Stripe, every month, automatically | Turn on emailed invoices and receipts in Stripe once. Nothing per customer |
| Self-serve credit pack | Stripe, at checkout | Nothing |
| Enterprise, or anyone paying by bank transfer or on terms | **You**, in the Stripe Dashboard | Steps below |

Needs: access to the Stripe account (test mode for staging, live mode for production), and a superadmin account in the app.

## Once: let Stripe email invoices

In the Stripe Dashboard:

1. **Settings → Billing → Invoices**: your company name, address, tax id, logo, invoice number prefix, default payment terms and footer.
2. **Settings → Customer emails**: turn on *Successful payments* (receipts), *Finalized invoices* and *Upcoming renewals*.
3. **Settings → Tax** (Stripe Tax) if you charge sales tax or VAT.
4. **Settings → Billing → Customer portal**: let customers download invoices and update their card. In the app, org admins reach the portal from their billing page (`POST /api/orgs/<org-id>/billing/portal`).

## Invoice an enterprise customer

1. **Work out what to charge.** For usage-based terms, export their usage for the period: Platform Ops → Spend (`/app/admin/spend`) or the organization's Spend page shows where credits went; the organization's reports download as CSV ([runbook 10](../runbooks/10-reporting-and-maintenance.md)). Keep what you used with your records.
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
   - **Credits:** the organization's Billing tab → **Add credits**, with the amount and the Stripe invoice number as the **Note** (or `POST /api/admin/billing/<org-id>/credits` with `{"amount": 50000, "note": "INV-0042"}`). The grant goes on the credit ledger with your note, and in the audit log.

   The app doesn't hear about invoices made in the Dashboard: Stripe's `invoice.paid` webhook adds credits automatically only for self-serve subscriptions and credit packs. Grant manual invoices' credits yourself, once.
6. **Check:** the organization's Billing tab shows the plan and new balance. Stripe → the invoice shows *Paid* once they pay. If they don't, Stripe marks it *Past due*: decide whether to [suspend the organization](07-suspend-or-delete-a-tenant.md#suspend-or-reactivate).

## Resend, correct or refund

All in the Stripe Dashboard:

- **Resend:** the invoice → *Send invoice* again (or copy its payment link).
- **Correct an unpaid invoice:** *Void* it and create a new one. **A paid one:** issue a *Credit note*.
- **Refund:** the payment → *Refund*. The app doesn't take credits back: if you refund credits, ask a developer to record a negative adjustment, or note it on the next invoice.

## Check self-serve billing works

On staging, with Stripe test keys:

- the Stripe webhook endpoint for `https://<domain>/api/webhooks/stripe` shows recent deliveries succeeding (Developers → Webhooks);
- after a test subscription renews (use a Stripe test clock), the organization's commerce events (`GET /api/admin/billing/<org-id>/commerce-events`) show the payment and the monthly credits, and Stripe emailed the invoice.

Billing details, failure modes and settings: [billing and credits runbook](../runbooks/09-billing-and-credits.md), [billing feature doc](../features/billing.md).

## What's missing

- **No in-app invoices or receipts.** Organization admins see their plan, balance and ledger, and reach Stripe's portal for invoices.
- **Manual invoices aren't linked to the app.** Paying a Dashboard invoice doesn't add credits; a webhook path for invoices with `organizationId` and `creditsAmount` metadata exists but only fires for `billing_reason: "one_time"`, which Stripe doesn't send for Dashboard invoices.
- **No self-serve checkout page:** the APIs exist, but with simulated payments off, plan changes go through a superadmin.

These are recorded in `docs/plans/todo.md`.
