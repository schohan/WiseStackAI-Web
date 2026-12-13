# Module: Benchmark

## Responsibility

The web app creates and stores dataset-backed benchmarks and queues each run as a `benchmark_run` job in the MongoDB `jobQueue` collection. A TypeScript worker (`ROLE=worker`) claims the job, calls the models, scores the answers, and writes progress and results straight to MongoDB; the UI polls the benchmark. It stores per-sample results and supports recommendation selection and project approved model promotion.

See the [job lifecycle](../../02-architecture/05-eval-pipeline.md) and [workflow spec](../../features/benchmarks/workflows/runs/spec.md).

## Public API (user-facing)

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/orgs/:orgId/benchmarks` | List benchmarks (filterable by team/project/status) |
| POST | `/api/orgs/:orgId/benchmarks` | Create benchmark configuration (draft / ready to run per product rules) |
| GET | `/api/orgs/:orgId/benchmarks/:evalId` | Get benchmark details, status, and summary |
| DELETE | `/api/orgs/:orgId/benchmarks/:evalId` | Cancel benchmark |
| POST | `/api/orgs/:orgId/benchmarks/:evalId/run` | Submit a run and return **202 Accepted** with **`runId`** |
| GET | `/api/orgs/:orgId/benchmarks/:evalId/results` | Per-sample results |
| GET | `/api/orgs/:orgId/benchmarks/:evalId/recommendations` | Three-tier recommendations when completed |
| GET | `/api/orgs/:orgId/benchmarks/:evalId/export` | Export benchmark report |
| POST | `/api/orgs/:orgId/benchmarks/:evalId/share` | Share results with users/teams |

## Job queue

| Item | Value |
| --- | --- |
| Job type | `benchmark_run` (`benchmark-job.schema.ts`); payload holds `organizationId`, `benchmarkId` and `mock` only |
| Active key | `benchmark_run:<benchmarkId>`, so one run per benchmark is active at a time |
| Checkpoints | `benchmarkUnitCheckpoints`; a job taken over after a worker dies resumes from the last finished unit |
| Cancel | `DELETE .../benchmarks/:evalId` sets the job's cancel flag; the worker aborts within a few seconds and marks the run cancelled |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `benchmarks` | Read/Write | Benchmark run records, status, `progress`, recommendations |
| `benchmarkResults` | Read/Write | Per-sample scores and model responses |
| `projects` | Read | Parent project and its compliance requirements |
| `goldenDatasets` | Read | Dataset samples / refs for execution |
| `stagedModels` | Read | Staged model metadata for requests and reporting |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Project / Benchmark Scenarios / Golden Dataset / Prompts / Model Registry | Parent project, the benchmark's own scenario, dataset and prompt from the same project, and inputs for `EvalRunRequest` |
| **job-queue** | Enqueue, cancel and lease handling (`lib/modules/job-queue/`) |
| Billing | Credits / tier limits |
| Audit | Creation, completion, sharing |
| **Project module** | `POST /projects/:projectId/accept-benchmark` writes `approvedModel` on the benchmark; a later approval for the same project and scenario sets `supersededAt` / `supersededBy` on the earlier one |
| **Drift module** | Reads `triggeredByDriftAlertId` on benchmark creation when a drift re-evaluate flow creates the benchmark |

## Permissions Required

| Permission | Used By |
| --- | --- |
| `benchmark.run` | Create and execute a benchmark |
| `benchmark.read` | View details and results |
| `benchmark.export` | Export report |

## Invariants

- Benchmarks are scoped to `organizationId`, with optional `teamId` and `projectId`.
- Creation validates project, scenario, dataset, prompt, models, permissions, and tier/credit limits. A dataset or prompt from another project is rejected.
- Each benchmark picks its own `scenarioId` (changeable while it is a draft). Model ids come from the benchmark's shortlist (`shortlistedModelIds`).
- **Statuses:** `queued` → `running` → `completed` | `failed` | `cancelled`. Transitions are monotonic; the worker never moves a finished run back.
- **Run response:** `POST .../run` returns **202** with **`runId`**; clients poll benchmark status.
- **`progress`:** `{ completed, total }` written by the worker at most once a second.
- **Per-model errors** stored where applicable (`errorDetails`).
- Completed runs link the dataset and prompt versions used (reproducibility).
- Failed benchmarks include error detail per model when available.
- **`triggeredByDriftAlertId`:** set at creation time only (immutable); provides lineage from drift event to benchmark run.
- **`approvedModel`:** set via `POST /projects/:projectId/accept-benchmark` (not directly writable on the benchmark). A project has one current approved model per scenario (no scenario = General); approving another marks the earlier one superseded.

## Document Structures

### Benchmark (illustrative)

```
{
  _id, organizationId, teamId, projectId,
  scenarioId, promptChoice, datasetId, datasetVersion,
  modelIds: [],
  shortlistedModelIds: [],
  config: { metrics, runsPerSample, temperature, inferenceSettings, ... },
  status: "queued" | "running" | "completed" | "failed" | "cancelled",
  progress: { completed: number, total: number },
  recommendations: {
    performance: { modelId, rationale, scores },
    budget: { modelId, rationale, scores },
    balanced: { modelId, rationale, scores }
  },
  startedAt, completedAt,
  createdBy,

  // Set when this benchmark was created by a drift alert re-evaluate action.
  // Provides full lineage: drift event → benchmark → potential new validated selection.
  triggeredByDriftAlertId?: string,

  // Set when this benchmark's model is approved for its project and scenario
  // (via POST /projects/:projectId/accept-benchmark). supersededAt/supersededBy
  // are set when a later approval replaces it.
  approvedModel?: { modelId, tier, acceptedAt, acceptedBy, prompt?, supersededAt?, supersededBy? },

  createdAt, updatedAt
}
```

### Benchmark Result (per sample per model)

```
{
  _id, benchmarkId, organizationId,
  modelId, sampleIndex,
  input, expectedOutput, actualOutput,
  scores: { accuracy, completeness, hallucinationRate, formatCompliance },
  latencyMs, tokenUsage: { input, output },
  createdAt
}
```

## Key Files

| File | Purpose |
| --- | --- |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.schema.ts` | Benchmark types and status enum; `triggeredByDriftAlertId`, `scenarioId`, `promptChoice`, `approvedModel` fields |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.repository.ts` | Persistence; `updateProgress`, `recordPerModelError` per plan |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark.service.ts` | Validation, credit guard, **enqueue** (no in-process mock execution at target state) |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runs/benchmark-job.ts` | Queue job handler: runs the benchmark in the worker and records results or failure |
| `apps/control-plane/src/lib/features/benchmarks/workflows/runtime/benchmark-runtime.ts` | Model calls, scoring and trace recording for one run |
| `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/...` | Org-scoped routes |

## Not built

A live SSE stream for benchmarks, a separate trace store and metrics rollups were designed but not built. The designs are in [`docs/archive/unbuilt-modules/`](../../archive/unbuilt-modules/).

## Application Use Cases

- **UC-1.4:** Run Multi-Dimensional Model Analysis
- **UC-1.5:** Get Three-Tier Recommendations
- **UC-1.7:** Run Custom Benchmark Against Golden Dataset (model selection or all matching scenario models)
- **UC-1.8:** Share and Export Benchmark Results
- **UC-1.9:** View Decision History
