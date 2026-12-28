# Job lifecycle

Long-running work runs in worker processes, not in the web request. The web process checks a request, charges credits, saves the product record and queues a job in MongoDB (`jobQueue`). A worker claims the job with a lease, runs it, and writes progress and results back to the product record. Quick Compare pages receive those updates over server-sent events (`pages/api/orgs/[orgId]/quick-compare/[matchId]/events.ts`); other pages poll. The queue is in [job-queue](../../src/lib/modules/job-queue/); each job type has a handler registered in [job-handlers.ts](../../src/lib/modules/job-queue/job-handlers.ts).

| Job type | Queued by | Handler |
| --- | --- | --- |
| `quick_compare` | Quick Compare run or rerun | `src/lib/features/quick-compare/workflows/quick-compare/` |
| `quick_prompt` | Quick Prompt | `src/lib/modules/quick-prompt/` |
| `golden_synthesis` | Drafting cases or criteria | `src/lib/features/golden-synthesis/workflows/synthesis/` |
| `benchmark_run` | Starting a benchmark, drift re-checks | [benchmark-job.ts](../../src/lib/features/benchmarks/workflows/runs/benchmark-job.ts) |
| `registry_refresh` | A superadmin refresh (`pages/api/admin/ops/registry-refresh-jobs/`) or a due schedule in the maintenance pass | `src/lib/features/model-ingestion/workflows/job-management/registry-refresh-job.ts` |
| `auto_top_off` | Credits fall to an organization's auto top-off threshold | `src/lib/features/billing/workflows/accounts/auto-top-off-job.ts` |

Jobs that can't run twice at once (a benchmark run, a registry refresh) carry an `activeKey`; a unique index stops a second active job for the same thing. Only one registry refresh runs at a time, with a single attempt. Failed jobs are retried with backoff up to `maxAttempts` (3 by default). Finished jobs are deleted after 7 days.

A job holds only ids (plus a mock flag); the worker reads everything else, including provider credentials, from the database when it runs. No key is stored with a job.

## Benchmarks

How each case is scored, how judge metrics (including `rubric_score`) work, and how models are ranked and recommended: [07-benchmark-scoring.md](07-benchmark-scoring.md). This section covers the run itself.

Creating a benchmark and starting it are separate requests. The start route is `POST /api/orgs/:orgId/benchmarks/:benchmarkId/run`. It returns `202` and the `runId` when the job is queued.

```mermaid
sequenceDiagram
    actor Member
    participant Web
    participant Mongo as MongoDB
    participant Worker
    participant LLM as Model providers
    Member->>Web: Start a saved benchmark
    Web->>Mongo: Check inputs, charge credits, queue benchmark_run
    Web-->>Member: 202 and runId
    Worker->>Mongo: Claim the job (lease)
    Worker->>Mongo: Read cases, models, prices, credentials
    loop Each case × model × run
        Worker->>LLM: Model, tool and judge calls
        Worker->>Mongo: Save the finished unit (checkpoint) and progress
    end
    Worker->>Mongo: Save results and traces, finish the job
    Member->>Web: GET benchmark detail (the page polls)
```

Each finished unit is saved in `benchmarkUnitCheckpoints`, so a job taken over after its worker stopped skips the units already done. A failed or cancelled run is refunded. Reading a run reconciles it with its job: a run whose job ended without recording it is failed and refunded. See the [benchmark runbook](../runbooks/08-benchmark-runs.md).

## Synthesis and Quick Compare

- Golden synthesis reads uploaded documents from storage, drafts cases or criteria with the chosen model, and stops at `ready_for_review`. Committing the draft creates a golden dataset. Draft-only modes (`draft_criteria`, `draft_cases`) are edited in place and never committed. See [golden synthesis](../features/golden-synthesis.md) and the [drafting runbook](../runbooks/07-datasets-and-drafting.md).
- Quick Compare sends one prompt (and optional context or image) to each model and records each answer. See [Quick Compare](../features/quick-compare.md).
- A registry refresh reads the selected catalog sources through the platform provider connections, updates staged models and records the outcome in `registryRefreshJobs` and `registryRefreshOutcomes`. See [model ingestion](../features/model-ingestion.md).

`INFERENCE_MODE=mock` runs every job type without calling a provider: Quick Compare, Quick Prompt and synthesis return sample output; benchmarks run the real scoring against a deterministic mock model. For operations and stuck jobs, see [operations](04-infrastructure.md).
