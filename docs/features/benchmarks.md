# Feature: Benchmarks

## Purpose

Runs a golden dataset against selected models, scores every case, ranks the models, stores per-case results and
traces, and records the model decision for the project. How scoring and ranking work:
[Benchmark scoring](../02-architecture/07-benchmark-scoring.md). How a queued job moves through the worker:
[job lifecycle](../02-architecture/05-eval-pipeline.md).

Non-goals:

- Dataset storage is [golden datasets](golden-datasets.md); generating a dataset is [golden synthesis](golden-synthesis.md).
- The job queue and worker loop live in `lib/modules/job-queue/`; this feature only supplies the `benchmark_run` handler.
- The scenario catalog lives in `lib/modules/benchmark-scenarios/`. Projects own benchmarks, datasets and prompts.

## Workflows

### Definitions and runs

A benchmark has two kinds of document in `benchmarks`. A definition (`kind=definition`, status
`draft | active | archived`) holds the scenario, dataset, prompt choice, model shortlist and config. Each run
(`kind=run`, status `queued | running | completed | failed | cancelled`) points at its definition.

Trigger: a member with `benchmark.run` creates a definition (`POST benchmarks`), then starts a run
(`POST benchmarks/[benchmarkId]/runs`), or submits a queued run (`POST benchmarks/[benchmarkId]/run`).

Steps:

1. Validate the project, scenario, dataset version (field schema for extraction, criteria for `rubric_score`),
   prompt, case files, models (exist and are allowed by org model access), judge model access and the monthly benchmark
   limit (`checkBenchmarkLimit`). A dataset or prompt from another project is rejected.
2. If the org policy requires a clean PII scan, the dataset version must pass it.
3. Estimate the credit cost and deduct it (`benchmark_run` ledger entry). Not enough credits returns an error
   before anything is queued.
4. Enqueue a `benchmark_run` job in `jobQueue` with active key `benchmark_run:<benchmarkId>`. The payload holds
   ids only (`organizationId`, `benchmarkId`, `mock`). If enqueue fails the credits are refunded.
5. A worker (`ROLE=worker`) claims the job, reads the run input fresh (`buildRunInput`), calls the models,
   scores each case (deterministic metrics, then judge metrics) and ranks models. It writes `progress`,
   `benchmarkResults`, `benchmarkTraces` and `benchmarkArtifacts`, and checkpoints each finished unit in
   `benchmarkUnitCheckpoints` so a job taken over after a worker dies resumes from the last unit.
6. On completion the service records the summary and builds `recommendations`
   (a `BenchmarkRecommendationSet` whose `recommendations` field is a `Recommendation[]`, one per tier).
   On failure it records a user-facing `errorMessage` and refunds the credits.

Invariants:

- A run belongs to one project in one org. One job per benchmark is active at a time.
- Run status only moves forward; the worker never reopens a finished run.
- Completed runs keep snapshots of the models, prompt and judge they used (`modelSnapshots`, `promptSnapshot`,
  `judgeSnapshot`), so later catalog changes do not rewrite history.
- `triggeredByDriftAlertId` is set at creation only, when drift opened the run.

Definition lifecycle: `POST benchmarks/[benchmarkId]/lifecycle` with `action` = `archive | restore | delete |
discard | copy`. Copy also needs `benchmark.read`. Delete cancels active runs and removes the definition with its
runs, results, traces and artifacts.

### Cancel

Trigger: `DELETE benchmarks/[benchmarkId]` (`benchmark.run`).

Steps (all in the web request, `cancelBenchmark`):

1. Only `queued` or `running` runs can be cancelled. Anything else returns 409 `INVALID_STATE`.
2. Set the active job's cancel flag. A waiting job is cancelled at once; a running one stops at its next model call.
3. Set the run to `cancelled`.
4. Refund `min(re-estimated cost, outstanding charge)`, where outstanding = `benchmark_run` charges minus refunds
   for this benchmark. The refund re-estimates from the dataset and config, so it throws if either is missing.
5. Write a `benchmark.cancel` audit entry.

Cancelling never deletes results already written.

### Recommendations and approval

Trigger: a completed run.

- `GET recommendations` (`benchmark.read`) lists tiers; `POST recommendations/select` (`benchmark.run`) records the
  chosen tier.
- `POST approve-model` (`benchmark.run`) proposes a tier as the project's model (`submitRecommendation`). Cost
  guardrails from [FinOps](finops.md) run here, against the current workload plan and registry price; the pick's stored
  projection is replaced with the same figures.
  `POST projects/[projectId]/decision-without-benchmark` does the same for a comparison's choice. `POST recommendation` (`benchmark.run`) resubmits or withdraws it.
  By default the pick is approved at once, with a written reason, and logged as self-approved. When an organization
  admin requires approvals (`organizations.settings.governance.approval.requireApproval`), it waits.
- `GET/POST review-recommendation` (`benchmark.approve` to decide) lets a different user approve or reject it.
  A proposer with `benchmark.run` can finalize their own waiting pick when approvals aren't required.
  Approval sets `approvedModel`; `POST projects/[projectId]/accept-benchmark` (`benchmark.run`) does the same.
  A project has one current approved model per scenario; a later approval sets `supersededAt` / `supersededBy` on
  the earlier one.
- Decision history, comments and the decision brief live under `pages/api/orgs/[orgId]/decisions/`.

### Export, share, traces

- `GET export` (CSV or JSON) checks `benchmark.read`. `benchmark.export` is written as the audit action.
- `GET decisions/[benchmarkId]/brief` checks `benchmark.export`.
- `GET/POST share` (`benchmark.read`) reads and sets `sharedWith`.
- `GET traces` (`benchmark.read`) reads `benchmarkTraces` for a run.

## Access

| Permission | Routes | Enforced by |
| --- | --- | --- |
| `benchmark.read` | list, detail, `runs` GET, `results`, `traces`, `estimate`, `export`, `share`, `recommendations` GET | `requirePermission` in each route under `pages/api/orgs/[orgId]/benchmarks/` |
| `benchmark.run` | create, `PUT`, cancel, `runs` POST, `run`, `lifecycle`, `recommendation`, `recommendations/select`, `approve-model`, `canonical-dataset`, `drift-watch` | same |
| `benchmark.approve` | `review-recommendation` decisions | same |
| `benchmark.export` | decision brief | `pages/api/orgs/[orgId]/decisions/[benchmarkId]/brief.ts` |
| Superadmin | Platform Ops list, cancel, rerun | `pages/api/admin/ops/eval-runs/` |

`GET benchmarks/access` returns `{ enabled, canRead, canRun }` for the UI. The `enableCustomBenchmark` flag
(on for every plan) is read by `isBenchmarksEnabled` in `lib/features/benchmarks/workflows/runs/benchmark-access.ts`.

## Data

Writes:

| Collection | Holds |
| --- | --- |
| `benchmarks` | Definitions and runs: status, progress, config, snapshots, summary, recommendations, approval, share list, drift watch |
| `benchmarkResults` | Per-case, per-model output, scores and judge evidence |
| `benchmarkTraces` | Trace events per run |
| `benchmarkArtifacts` | Artifacts recorded with trace events |
| `benchmarkUnitCheckpoints` | Finished units, for resume after a worker dies |
| `decisionComments` | Comments on a decision |
| `jobQueue` | The `benchmark_run` job (owned by job-queue) |

Reads: `goldenDatasets` and versions, `projects`, model registry collections, billing ledger and account (charge
and refund), `driftConfigs` (drift watch).

## Config and flags

- Flag `enableCustomBenchmark` (system config, on for every plan).
- Monthly benchmark limit comes from the plan (`lib/features/billing/workflows/accounts/plan-config.ts`).
- Shared runtime settings: `INFERENCE_MODE` (`mock` runs the deterministic mock), `WORKER_CONCURRENCY`.

## Operations

- Trigger: a member starts a run; drift can open a re-benchmark. Platform Ops lists all runs at `/app/admin/ops`.
- Cancel: tenant `DELETE benchmarks/[benchmarkId]`; superadmin `POST /api/admin/ops/eval-runs/[runId]?action=cancel`
  (`cancelEvalRunForAdmin` in `lib/modules/admin/ops.service.ts`) sets the job cancel flag and records the cancel.
- Failures: the run moves to `failed` with `errorMessage`; operator detail is in `failureCode`, `failureDetail` and
  `failureSource` (never returned to customers). Credits are refunded on failure and cancel.
- A run whose job ended without recording it is settled by `reconcileWithJob` on the next read.
- Stuck jobs and leases: [triage a stuck job](../02-architecture/04-infrastructure.md#triage-a-stuck-job).
  Runbook: [benchmark runs](../runbooks/08-benchmark-runs.md).

## Code map

| Path | Role |
| --- | --- |
| `lib/features/benchmarks/workflows/runs/benchmark.service.ts` | Validate, charge, enqueue, record results, cancel, refund, recommendations, export |
| `lib/features/benchmarks/workflows/runs/benchmark.schema.ts` | Types, statuses, collection names |
| `lib/features/benchmarks/workflows/runs/benchmark.repository.ts` | Persistence |
| `lib/features/benchmarks/workflows/runs/benchmark-job.ts` | `benchmark_run` handler run by the worker |
| `lib/features/benchmarks/workflows/runs/decision-history.service.ts` | Decision history |
| `lib/features/benchmarks/workflows/runtime/` | Model calls, scoring, traces, unit checkpoints |
| `lib/features/benchmarks/ui/` | Svelte pages and components |
| `pages/api/orgs/[orgId]/benchmarks/` | Tenant routes |

## Not built

- Live SSE stream for run progress (the UI polls).
- Separate trace store and metrics rollups ([designs](../archive/unbuilt-modules/)).
