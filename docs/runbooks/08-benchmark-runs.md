# Runbook: Benchmark runs (and stuck jobs)

## What and when

A member scores shortlisted models on a dataset. The run costs credits up front and is refunded if it fails. Results lead to a recommendation, an approval and drift watch. Needs benchmark permissions; approval needs `benchmark.approve`.

## Code path

1. Wizard: `apps/control-plane/src/pages/app/projects/[projectId]/benchmark/new.astro` → `apps/control-plane/src/lib/features/benchmarks/ui/BenchmarkCreationWizard.svelte`. The steps are Scenario, Models, Dataset (see 07) and Run.
2. Estimate: `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/estimate.ts`.
3. Run: `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/run.ts` → `BenchmarkService.runBenchmark` in `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.service.ts`:
   - deducts credits; costs are in `apps/control-plane/src/lib/features/billing/workflows/accounts/credit-costs.ts`
   - submits to `apps/execution-plane/app/api/evals.py` (`POST /jobs/evals`). The benchmark id is the job id in both planes.
4. Results come back as callbacks from `apps/execution-plane/app/callbacks/control_plane_client.py` to `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/status.ts`, `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/result.ts` and `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/trace.ts`. `syncFromBackend` is the pull fallback.
5. Failure, cancellation or a lost job runs `refundCreditsIfNeeded`.
6. Stale jobs: the maintenance endpoint (see 10) calls `reconcileStaleExecutionJobs` in `apps/control-plane/src/lib/features/operations/reconcile-stale-jobs.ts`.
7. After the run: recommendation, approval (`approve-model.ts`), drift watch (see 13).

## Data

| Collection | Notes |
| --- | --- |
| `benchmarks` | `status`, `errorMessage`, `sourceMatch` (the Quick Compare it came from); the charge is only in `creditUsageRecords` (reason `benchmark_run`) |
| `benchmarkResults`, `benchmarkTraces`, `benchmarkArtifacts` | Scores and traces |
| `creditUsageRecords` | Charge, and a refund if the run failed |

## Settings

`EXECUTION_PLANE_URL`, `INTERNAL_SERVICE_TOKEN`, `EXEC_INFERENCE_MODE`, `EXEC_JOB_SEAL_KEY` (live). Judge and metric settings: `docs/02-architecture/07-benchmark-scoring.md`.

## Test it

- Unit: `npx vitest run apps/control-plane/src/lib/features/benchmarks/tests apps/control-plane/src/lib/features/operations`.
- Python: `pnpm test:bg:py`.
- E2E: `pnpm test:e2e aiml-engineer.spec.ts engineering-leader.spec.ts`.
- Manual: start a benchmark with 1 model and a 4-case dataset in mock mode. Expect "completed" within a minute and the estimated credits charged.

## Debug it

Stuck runs: follow the triage chart in `docs/02-architecture/04-infrastructure.md`. In short:

1. `db.benchmarks.findOne({_id: <id>}, {status:1, updatedAt:1, errorMessage:1})`
2. `curl localhost:8001/healthz` and `curl localhost:8001/readyz`
3. `curl -H "Authorization: Bearer $INTERNAL_SERVICE_TOKEN" localhost:8001/jobs/evals/<id>`
4. If the execution plane has finished but the control plane hasn't, check the callback token and URL, then trigger maintenance (see 10).

Platform Ops (`/app/admin/ops`) shows both planes' views of a run.

## Failure modes

| Symptom | Cause | Fix |
| --- | --- | --- |
| "Insufficient credits" | Balance below the estimate | Top up (see 09) |
| Stuck in "running" | Callbacks not arriving | Fix the token or URL; run maintenance |
| "backend job not found" | The execution plane lost the job (restart, different database) | Run is failed and refunded; run again |
| Failed with provider errors | Key, rate limit or model removed | Check `apps/execution-plane/docs/runbook.md` |

## Undo

Cancel a queued or running benchmark: DELETE on `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId].ts` (`cancelBenchmark`). It asks the execution plane to stop, syncs, then marks the run cancelled. A refund happens only if that sync finds the run failed or cancelled, so check `creditUsageRecords` afterwards and add credits by hand if needed (see 09). Completed runs can't be undone; archive them with `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/lifecycle.ts`.
