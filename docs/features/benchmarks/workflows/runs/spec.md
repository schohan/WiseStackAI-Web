# Workflow: Runs

## Trigger and actor

A member with `benchmark.run` starts a run. Readers use `benchmark.read`.

## Steps

1. Validate the prompt version, dataset version (field schema for extraction, criteria for `rubric_score`), case files, judge model access, models and credit balance.
2. Create the benchmark, then start it through the separate run endpoint. The run endpoint queues a `benchmark_run` job in the MongoDB `jobQueue` collection.
3. A worker (`ROLE=worker`) claims the job, calls the models, scores each case (deterministic, then judge metrics) and ranks models. It writes progress and `benchmarkResults` straight to MongoDB, checkpointing each finished unit so another worker can resume the run if this one dies; the web app then builds recommendations and the UI polls the benchmark. See [Benchmark scoring](../../../../02-architecture/07-benchmark-scoring.md).
4. Decision history reads the finished recommendation.

## Invariants

- A run belongs to one project in one org.
- The tenant record (`benchmarks`) and the queue job (`jobQueue`) are both in MongoDB. One job per benchmark is active at a time (active key `benchmark_run:<benchmarkId>`).
- A cancel sets the job's cancel flag; the worker aborts and marks the run cancelled. A job still waiting is cancelled at once.
- Cancelling a finished run does not delete results.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/benchmarks` | List runs |
| POST | `/api/orgs/:orgId/benchmarks` | Create benchmark |
| POST | `/api/orgs/:orgId/benchmarks/:benchmarkId/run` | Submit run and return 202 |
| DELETE | `/api/orgs/:orgId/benchmarks/:benchmarkId` | Cancel run |
| GET | `/api/orgs/:orgId/benchmarks/:benchmarkId` | Detail |
| GET | `/api/admin/ops/eval-runs` | Superadmin list |
| POST | `/api/admin/ops/eval-runs/:runId?action=cancel` | Superadmin cancel |

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.service.ts` | Validate, credit guard, enqueue, record results, cancel |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.schema.ts` | `benchmarks` and `benchmarkResults` |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.repository.ts` | Persistence |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/decision-history.service.ts` | Decision history reads |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark-job.ts` | Queue job handler run by the worker |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runtime/` | Model calls, scoring, traces and unit checkpoints |
| `apps/control-plane/src/lib/modules/job-queue/` | Queue, leases, cancel flags and the worker loop |
| `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/` | Tenant routes |
