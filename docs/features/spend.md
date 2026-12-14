# Feature: Spend

## Purpose

Shows how tenant credits were spent, and, for superadmins, what upstream providers charged WiseStack.

Non-goals:

- Credit balance, grants, packs and `deductCredits` belong to [billing](billing.md).
- Cost projections and guardrail warnings are [FinOps](finops.md).
- Spend does not change how many credits a run costs.

## Workflows

### Credit reporting

Trigger: billing writes a `creditUsageRecords` row when a run charges or refunds credits; a member opens
`/app/spend`; a superadmin opens `/app/admin/spend`.

Steps:

1. Benchmark, quick compare (model match), quick prompt and golden synthesis pass team, project and the request
   actor into `deductCredits`.
2. Benchmark, model match and prompt test also store one model line per model. The lines sum to the ledger amount.
3. A refund copies that scope, stores `reversesUsageId` and `spendReason`, and negates the model lines.
4. `CreditSpendService.summarize` nets charges and refunds for a date range and the previous window of the same
   length, including a per-member bucket.
5. `CreditSpendService.listExecutions` returns one page of ledger lines. Without `billing.view` the route sets
   `createdBy` to the caller.

Grants, pack purchases and plan allowances stay on the ledger without model lines. They show as credits added and
are left out of the execution list.

Invariants:

- A spend row's model lines sum to its `amount`. A full refund nets that activity to zero.
- Missing team, project or member is reported as Unassigned.
- A member cannot read another member's lines by passing `createdBy`.

Query parameters: `from`, `to` (default last 30 days; date-only values are UTC days and `to` includes the whole
day), `teamId`, `projectId`, `reason`. Executions also take `createdBy`, `limit` (default 25, max 100) and `cursor`.

### Provider cost

Trigger: a benchmark, model match or prompt completion includes a provider dollar amount.

1. At dispatch the caller stores the WiseStack connection adapter (`openrouter`, `anthropic`, `openai-compatible`,
   or `unknown`) on the execution.
2. When the provider reports `provider_cost_usd` or `cost_usd`, spend upserts a `providerCostRecords` row keyed by
   `sourceKey`, so a repeated ingest updates the same row.
3. `ProviderCostService.summarize` groups rows by billing provider, organization and activity for
   `GET /api/admin/spend/providers`.

Invariants:

- `billingProvider` is the connection WiseStack paid, not the host behind it. Two orgs routed through OpenRouter
  add into one OpenRouter total.
- A credit refund does not change or delete provider rows. Tenants never see provider dollars.
- Golden synthesis writes a row only when its provider response includes a cost; today it does not.
- Migration 030 copied benchmark results that already stored `metadata.providerCostUsd`. Quick compare and prompt
  history did not keep dollars, so their bills start with new runs.

## Access

| Check | Routes | Enforced by |
| --- | --- | --- |
| Org membership | `GET spend/executions` (own lines) | `resolveTenantContext`; `createdBy` forced to the caller |
| `billing.view` | `GET spend`, any member's executions, legacy `GET billing/spend` | `requirePermission` in `pages/api/orgs/[orgId]/spend/` |
| Superadmin | `/api/admin/spend/organizations`, `/api/admin/spend/organizations/[orgId]`, `/api/admin/spend/providers`, legacy `/api/admin/billing/spend` and `/api/admin/billing/[orgId]/spend` | `requireSuperadmin` |

The customer-service agent tool `get_credit_spend` calls `GET /api/orgs/[orgId]/spend`. Admin, provider and
execution routes are not in the agent catalog.

## Data

| Collection | Access | Holds |
| --- | --- | --- |
| `providerCostRecords` | write | One row per reported provider bill, keyed by `sourceKey` |
| `creditUsageRecords` | read | Ledger written by billing |
| `users`, `organizations`, `teams`, `projects` | read | Names on report rows |
| `benchmarks`, `quickCompares`, `quickPrompts`, `goldenSynthesisJobs` | read | Activity names |
| `benchmarkResults` | read (backfill) | `metadata.providerCostUsd` |

## Config and flags

None. Spend has no env var, flag or system-config key.

## Operations

- Reports are read on request; there is no schedule or job to cancel.
- Cancelling a benchmark or match refunds credits and does not delete the provider bill.
- Failures: a failed report query returns `INTERNAL_ERROR` and writes nothing. A failed provider-cost upsert
  leaves the credit charge in place; the next completion with the same `sourceKey` replaces it.
- Backfills: `apps/control-plane/src/lib/db/backfill-credit-spend.ts` (historical eval and model-match scope) and
  migration `030-spend-member-and-provider-cost` (one-time provider dollars).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/spend/workflows/reporting/credit-spend.service.ts` | Report query and execution page |
| `lib/features/spend/workflows/reporting/credit-spend-lines.ts` | Model-line split and refund copy |
| `lib/features/spend/workflows/reporting/credit-spend-backfill.ts` | Historical scope backfill |
| `lib/features/spend/workflows/provider-cost/provider-cost.service.ts` | Upsert, summary, benchmark backfill |
| `lib/features/spend/workflows/provider-cost/provider-cost.schema.ts` | `providerCostRecords` |
| `lib/db/migrations/030-spend-member-and-provider-cost.ts` | Indexes and one-time backfill |
| `components/billing/SpendPage.svelte` | Org and personal spend |
| `components/billing/CreditSpendReport.svelte` | Org credit report |
| `components/admin/AdminSpendPage.svelte` | Superadmin organizations and providers |
