# Workflow: Reporting

## Trigger and actor

Billing writes a `creditUsageRecords` row when a run charges or refunds credits. The actor on that row is the member who started the execution. A member reads their own lines. A member with `billing.view` reads the org report. A superadmin reads any org, and the ranking.

## Steps

1. Evaluation, model match, prompt test, and golden synthesis pass team, project, workspace, and the request actor into `deductCredits`.
2. Evaluation, model match, and prompt test also store one model line per model. The line's credits sum to the ledger amount.
3. A refund copies that scope, stores `reversesUsageId` and `spendReason`, and negates the model lines.
4. `CreditSpendService.summarize` nets charges and refunds for a date range and the previous window of the same length, including a member bucket.
5. `CreditSpendService.listExecutions` returns one page of ledger lines. Without `billing.view`, the route sets `createdBy` to the caller.

Grants, pack purchases, and plan allowances stay on the ledger without model lines. They show up as credits added and are left out of the execution list.

## Invariants

- A spend row's model lines sum to its `amount`.
- A full refund of a charge nets that activity to zero in the report.
- `workspaceId` is the preset id.
- Missing team, project, workspace, or member is reported as Unassigned.
- A member cannot read another member's lines by passing `createdBy`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/spend` | Org spend report. Requires `billing.view`. |
| GET | `/api/orgs/:orgId/spend/executions` | Paginated lines. Membership is enough. Scope is self unless `billing.view`. |
| GET | `/api/orgs/:orgId/billing/spend` | Same org report. Kept so older clients keep working. |
| GET | `/api/admin/spend/organizations/:orgId` | Same report for a superadmin. |
| GET | `/api/admin/spend/organizations` | Organizations ranked by net credits spent. |
| GET | `/api/admin/billing/:orgId/spend` | Legacy superadmin report. |
| GET | `/api/admin/billing/spend` | Legacy ranking. |

Query: `from`, `to` (default last 30 days), `teamId`, `projectId`, `workspaceId`, `reason`. Executions also accept `createdBy` (ignored without `billing.view`), `limit` (default 25, max 100), and `cursor`. Date-only values are UTC days, and `to` includes that whole day.

The customer-service agent calls the org report as `get_credit_spend`. Admin and execution routes are not in the agent catalog.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/spend/workflows/reporting/credit-spend.service.ts` | Report query and execution page |
| `apps/control-plane/src/lib/features/spend/workflows/reporting/credit-spend-lines.ts` | Model-line split and refund copy |
| `apps/control-plane/src/lib/features/spend/workflows/reporting/credit-spend-backfill.ts` | Historical eval and model-match scope |
| `apps/control-plane/src/lib/db/backfill-credit-spend.ts` | CLI for that backfill |
| `apps/control-plane/src/components/billing/SpendPage.svelte` | Org and personal spend |
| `apps/control-plane/src/components/billing/CreditSpendReport.svelte` | Org credit report |
| `apps/control-plane/src/components/admin/AdminSpendPage.svelte` | Superadmin organizations and providers |
