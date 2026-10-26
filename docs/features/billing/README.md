# Feature: Billing

## Purpose

Tracks the subscription, credit balance, and Stripe commerce events for an organization.

## Non-goals

- Cost projections and guardrail warnings are FinOps.
- Evaluation and synthesis call billing to reserve or charge credits. They do not own the ledger.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Accounts | A member opens billing, changes plan, buys credits, or Stripe sends a webhook | `billingAccounts`, `creditUsageRecords`, and `billingCommerceEvents` match the subscription and the ledger | `src/lib/features/billing/workflows/accounts/` | [spec](workflows/accounts/spec.md) |
| Spend | A run charges or refunds credits, or an admin opens the spend report | Each spend row records the run, team, project, workspace, and model rates. The report groups them for the org and for superadmins | `src/lib/features/billing/workflows/spend/` | [spec](workflows/spend/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Organization | Plan tier on the org. Billing stores the Stripe ids and usage. |
| Evaluations and golden synthesis | Ask billing to estimate and deduct credits. |
| Drift | Drift add-on price and credit budget are billed here. |

## Status

Moved.
