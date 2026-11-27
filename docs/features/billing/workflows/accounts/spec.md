# Workflow: Accounts

## Trigger and actor

A member with `billing.view` reads the account. A member with `billing.manage` changes the plan or buys credits. Stripe calls the webhook.

## Steps

1. Read or update `billingAccounts`.
2. Plan changes and credit packs open a Stripe checkout or portal session.
3. The webhook writes commerce events and adjusts credits.
4. Other features call deduct and add on the same ledger.

## Invariants

- Credit balance changes are paired with a `creditUsageRecords` row.
- Stripe ids on the account are the source for subscription state after a webhook.
- Tier limits used by datasets and evaluations are resolved from this account.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/billing` | Overview |
| GET | `/api/orgs/:orgId/billing/credits` | Balance and history |
| GET | `/api/orgs/:orgId/billing/usage` | Usage |
| PUT | `/api/orgs/:orgId/billing/plan` | Plan change |
| POST | `/api/orgs/:orgId/billing/portal` | Stripe portal session |
| POST | `/api/webhooks/stripe` | Stripe events |
| GET | `/api/admin/billing/:orgId` | Superadmin detail |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.service.ts` | Usage, limits, plan changes, credits |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.schema.ts` | `billingAccounts` and `creditUsageRecords` |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/stripe.ts` | Stripe client and webhook handling |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/credit-costs.ts` | Credit prices for eval and synthesis |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/commerce-event.schema.ts` | `billingCommerceEvents` |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/api-errors.ts` | User-facing copy for billing API error codes |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/credit-balance-events.ts` | Browser event that updates the header credit balance |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/` | Tenant routes |
| `apps/control-plane/src/pages/api/webhooks/stripe.ts` | Webhook route |
