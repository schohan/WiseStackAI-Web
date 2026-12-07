# Workflow: Runs

## Trigger and actor

A member with `benchmark.run` starts a run. Readers use `benchmark.read`.

## Steps

1. Validate the prompt version, dataset version (field schema for extraction, criteria for `rubric_score`), case files, judge model access, models and credit balance.
2. Create the benchmark, then start it through the separate run endpoint. The Control Plane submits to the Execution Plane over HTTP.
3. The Execution Plane scores each case (deterministic, then judge metrics) and ranks models. Polling and optional callbacks reconcile progress and `benchmarkResults`; the Control Plane then builds recommendations. See [Benchmark scoring](../../../../02-architecture/07-benchmark-scoring.md).
4. Decision history reads the finished recommendation.

## Invariants

- A run belongs to one project in one org.
- The Control Plane stores the tenant record in MongoDB. The Python Execution Plane stores its job in a separate durable database.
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

Internal callbacks stay under `/api/internal/benchmarks/:runId/`.

## Code map

| File | Role |
| --- | --- |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.service.ts` | Validate, credit guard, submit, reconcile, cancel |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.schema.ts` | `benchmarks` and `benchmarkResults` |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.repository.ts` | Persistence |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/decision-history.service.ts` | Decision history reads |
| `apps/control-plane/src/lib/modules/benchmark-backend-client/` | Execution Plane client. Stays a platform module |
| `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/` | Tenant routes |
