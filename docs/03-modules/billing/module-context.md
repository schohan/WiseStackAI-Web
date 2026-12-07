# Module: Billing

## Responsibility

Manages subscription lifecycle, usage tracking, tier enforcement, and Stripe integration for organization billing.

## Public API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/billing` | Get billing overview (plan, usage, limits) |
| GET | `/api/orgs/:orgId/billing/credits` | Get credit balance and optional usage history (UC-P.2, Flow 2.1) |
| GET | `/api/orgs/:orgId/billing/usage` | Get detailed usage breakdown |
| PUT | `/api/orgs/:orgId/billing/plan` | Request plan change (upgrade/downgrade) |
| GET | `/api/orgs/:orgId/billing/invoices` | List invoices |
| POST | `/api/orgs/:orgId/billing/portal` | Create Stripe customer portal session |
| GET | `/api/admin/billing` | Admin: billing dashboard across all orgs |
| GET | `/api/admin/billing/orgs/:orgId` | Admin: detailed billing for a specific org |
| GET | `/api/admin/billing/:orgId/commerce-events` | Admin: purchase, plan-change, and payment history (same JSON shape for a future customer-service client) |
| PUT | `/api/admin/billing/orgs/:orgId/plan` | Admin: force plan change |
| POST | `/api/webhooks/stripe` | Stripe webhook handler (subscription events) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `billingAccounts` | Read/Write | Subscription state, usage counters, credit balance, Stripe IDs |
| `creditUsageRecords` | Read/Write | Per-transaction credit usage history (deduct/add with reason, benchmarkId) |
| `billingCommerceEvents` | Read/Write | Commercial history: purchases, plan changes, grants, renewals, payment status |
| `organizations` | Read | Org plan and tier info |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Stripe (external) | Payment processing, subscription management, webhooks |
| Organization module | Reads org plan, writes plan changes |
| Audit module | Logs billing events |
| Benchmark module | Deducts/refunds credits for eval runs |
| Golden synthesis module | Deducts credits on synthesis commit (`golden_synthesis`) |
| Notification module | Sends usage warnings and billing alerts |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `billing.manage` | Change plan, manage payment methods |
| `billing.view` | View billing overview, usage, invoices |

## Invariants

- Each organization has exactly one `billingAccounts` document.
- Billing account is created during org provisioning (SYS-5).
- Usage counters are updated in real-time: `currentSeats`, `benchmarksThisMonth`, `datasetStorageUsedMb`.
- Tier limits are enforced with configurable behavior: soft limits (warning at 80%, block at 100%) or hard limits.
- Plan changes mid-cycle are prorated (handled by Stripe).
- The Stripe webhook endpoint verifies webhook signatures before processing events.
- Free tier has no Stripe integration — limits are enforced locally.
- Usage resets monthly on the billing cycle date.

## Tier Limits Reference

| Limit | Free | Team | Platform | Enterprise |
| --- | --- | --- | --- | --- |
| Seats | 2 | 10 | 50 | Unlimited |
| Teams | 1 | 3 | 10 | Unlimited |
| Golden datasets | 0 | 5 | 25 | Unlimited |
| Dataset storage | 0 | 100 MB | 1 GB | 10 GB+ |
| Benchmarks / month | 0 | 50 | 200 | Unlimited |
| Recommendations / month | 5 | Unlimited | Unlimited | Unlimited |
| API access | No | Yes | Yes | Yes |

Projects are limited per org by `maxProjects` (`PLAN_PROJECT_LIMITS` in `lib/features/billing/workflows/accounts/plan-config.ts`: free 1, starter 5, growth 50, enterprise unlimited).

## Document Structure

```
{
  _id, organizationId,
  plan, tier,
  limits: { ... },
  usage: {
    currentSeats, benchmarksThisMonth,
    datasetStorageUsedMb
  },
  creditBalance,  // benchmark credits (UC-P.2)
  stripeCustomerId, stripeSubscriptionId,
  status: "active" | "trial" | "past_due" | "cancelled",
  trialEndsAt, currentPeriodEndsAt,
  createdAt, updatedAt
}
```

Credit usage records (creditUsageRecords): `{ _id, organizationId, amount (signed), reason, benchmarkId?, referenceId?, createdAt }`.

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.schema.ts` | Interfaces for BillingAccount document |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.repository.ts` | Data access for billingAccounts collection |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/billing.service.ts` | Usage tracking, limit enforcement, plan changes |
| `apps/control-plane/src/lib/features/billing/workflows/accounts/stripe.ts` | Stripe client wrapper and webhook processing |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/index.ts` | GET billing overview |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/credits.ts` | GET credit balance + optional usage history |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/usage.ts` | GET usage breakdown |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/plan.ts` | PUT plan change |
| `apps/control-plane/src/pages/api/orgs/[orgId]/billing/portal.ts` | POST Stripe portal session |
| `apps/control-plane/src/pages/api/webhooks/stripe.ts` | POST Stripe webhook handler |

## System Use Cases

- **SYS-10:** Set Up Billing & Subscription Tiers
- **UC-0.4:** Manage Billing and Subscriptions
