# Workflow: Spend

## Trigger and actor

A charge or refund writes a `creditUsageRecords` row. A member with `billing.view` reads the spend report. A superadmin reads the same report for any organization, and the cross-organization ranking.

## Steps

1. Evaluation, model match, prompt test, and golden synthesis pass team, project, workspace, and the actor into `deductCredits`.
2. Evaluation, model match, and prompt test also store one model line per model. The line's credits sum to the ledger amount. The line snapshots `input1kTokens` and `output1kTokens` from the registry at charge time.
3. A refund copies that scope, stores `reversesUsageId` and `spendReason`, and negates the model lines.
4. `CreditSpendService.summarize` nets charges and refunds for a date range and the previous window of the same length.

Grants, pack purchases, and plan allowances stay on the ledger without model lines. They show up as credits added.

Prompt tests accept optional `teamId`, `projectId`, and `workspaceId`. A prompt with none of those is reported as Unassigned.

## Invariants

- A spend row's model lines sum to its `amount`.
- A full refund of a charge nets that activity to zero in the report.
- `workspaceId` is the preset id.
- Missing team, project, or workspace is reported as Unassigned.
- Registry rates read during backfill are marked `rateSource: "backfill"`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/billing/spend` | Org spend report. Requires `billing.view`. |
| GET | `/api/admin/billing/:orgId/spend` | Same report for a superadmin. |
| GET | `/api/admin/billing/spend` | Organizations ranked by net credits spent. |

Query: `from`, `to` (default last 30 days), `teamId`, `projectId`, `workspaceId`, `reason`. Date-only values are UTC days, and `to` includes that whole day.

The customer-service agent calls the org route as `get_credit_spend`. The admin routes are not in the agent catalog.

## Code map

| File | Role |
| --- | --- |
| `src/lib/features/billing/workflows/spend/credit-spend.service.ts` | Report query |
| `src/lib/features/billing/workflows/spend/credit-spend-lines.ts` | Model-line split and refund copy |
| `src/lib/features/billing/workflows/spend/credit-spend-backfill.ts` | Historical eval and model-match scope |
| `src/lib/db/backfill-credit-spend.ts` | CLI for that backfill |
| `src/components/billing/CreditSpendReport.svelte` | Org billing and tenant admin report |
