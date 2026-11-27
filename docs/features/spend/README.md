# Feature: Spend

## Purpose

Shows how tenant credits were spent, and, for superadmins, what upstream providers charged WiseStack.

## Non-goals

- Credit balance, grants, packs, and `deductCredits` belong to billing.
- Cost projections and guardrail warnings are FinOps.
- This feature does not change how many credits a run costs.

## Workflows

| Workflow | Trigger | Outcome | Code | Spec |
| --- | --- | --- | --- | --- |
| Reporting | A charge or refund is written, or someone opens Spend | The org report, a member's executions, and the superadmin org ranking group `creditUsageRecords` | `apps/control-plane/src/lib/features/spend/workflows/reporting/` | [spec](workflows/reporting/spec.md) |
| Provider cost | A provider reports a dollar amount on a completed call, or a superadmin opens Providers | `providerCostRecords` stores that bill. The admin page sums it by billing connection | `apps/control-plane/src/lib/features/spend/workflows/provider-cost/` | [spec](workflows/provider-cost/spec.md) |

## Neighbors

| Neighbor | Relationship |
| --- | --- |
| Billing | Writes the credit ledger. Spend reads it. |
| Evaluations, model matcher, quick prompt, golden synthesis | Pass the actor into `deductCredits`. Eval, matcher, and prompt also record provider dollars when the provider reports them. |
| FinOps | Projects catalog cost. It does not read these two meters. |

## Status

Moved.
