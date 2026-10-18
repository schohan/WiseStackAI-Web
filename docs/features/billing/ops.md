# Operations: Billing

## Trigger

A billing admin opens org billing, changes plan, or buys a credit pack. Stripe posts to `/api/webhooks/stripe`. Superadmin can grant credits from admin billing.

## Schedule

Renewals arrive as Stripe webhooks. There is no in-app cron for invoicing.

## Cancel

Drift add-on cancel is `POST /api/orgs/:orgId/billing/add-ons/drift/cancel`. It schedules removal at period end. The subscription itself is changed through the Stripe portal.

## Failures

A rejected webhook is not applied to `billingAccounts`. A credit deduct that would pass the balance fails and does not write a usage row. Commerce events keep the payment status Stripe reported.
