# Schema: Spend

## Writes

| Collection | Workflow | Purpose |
| --- | --- | --- |
| `providerCostRecords` | Provider cost | One row per reported provider bill. `billingProvider` is the WiseStack connection (`openrouter`, `anthropic`, `openai-compatible`). `sourceKey` keeps a repeated ingest from inserting a second row. |

## Reads

| Collection | Workflow | Why it is not owned here |
| --- | --- | --- |
| `creditUsageRecords` | Reporting | Billing writes the ledger on deduct and refund. Spend groups it. |
| `users` | Reporting | Auth owns the member name shown on a spend row. |
| `organizations`, `teams`, `projects`, `presets` | Reporting | Those modules own the names on the report. |
| `evaluations`, `modelMatchers`, `quickPrompts`, `goldenSynthesisJobs` | Reporting | Those features own the activity name. |
| `evaluationResults` | Provider cost | Evaluations own the sample metadata. The provider-cost backfill copies `metadata.providerCostUsd` once. |
