# Feature: Billing

## Purpose

Tracks the subscription, credit balance, and Stripe commerce events for an organization.

## Non-goals

- Cost projections and guardrail warnings are FinOps.
- Evaluation and synthesis call billing to reserve or charge credits. They do not own the ledger.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Accounts | A member opens billing, changes plan, buys credits, or Stripe sends a webhook | `billingAccounts`, `creditUsageRecords`, and `billingCommerceEvents` match the subscription and the ledger | `apps/control-plane/src/lib/features/billing/workflows/accounts/` | [spec](workflows/accounts/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Organization | Plan tier on the org. Billing stores the Stripe ids and usage. |
| Evaluations and golden synthesis | Ask billing to estimate and deduct credits. |
| Spend | Reads `creditUsageRecords` and reports them. Billing does not own the report. |
| Drift | Drift add-on price and credit budget are billed here. |

## Status

Moved.
