# Workflow: Provider cost

## Trigger and actor

A benchmark, model match, or prompt completion includes a provider dollar amount. Spend writes a `providerCostRecords` row. A superadmin reads the total by billing connection. Tenants do not see these dollars.

Golden synthesis writes a row only when its provider response includes a cost. It does not today, so synthesis has no provider row.

## Steps

1. When the run is dispatched, the caller stores the WiseStack connection adapter (`openrouter`, `anthropic`, `openai-compatible`, or `unknown`) on the execution.
2. When the provider reports `provider_cost_usd` or `cost_usd`, Spend upserts a row keyed by `sourceKey`.
3. `ProviderCostService.summarize` groups those rows in Mongo by billing provider, organization, and activity.
4. Migration 030 copies benchmark results that already stored `metadata.providerCostUsd`. Quick Compare and prompt history did not keep the dollar amount, so those bills start with new runs.

A credit refund does not change or delete these rows.

## Invariants

- `billingProvider` is the connection WiseStack paid, not the host behind that connection.
- Two organizations routed through OpenRouter add into one OpenRouter total.
- Repeating the same result ingest updates the same `sourceKey`.
- Provider dollars are absent from `/app/spend`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/admin/spend/providers` | Provider totals for a date range. Superadmin only. |

Query: `from`, `to`. Defaults to the last 30 days.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/spend/workflows/provider-cost/provider-cost.schema.ts` | Collection and write shape |
| `apps/control-plane/src/lib/features/spend/workflows/provider-cost/provider-cost.service.ts` | Upsert, summary, benchmark backfill |
| `apps/control-plane/src/lib/db/migrations/030-spend-member-and-provider-cost.ts` | Indexes and the one-time benchmark backfill |
