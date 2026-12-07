# Module: Benchmark

## Responsibility

The Control Plane creates and stores dataset-backed benchmarks, submits them over HTTP to the in-repo Python Execution Plane, and reconciles progress and results through polling and optional callbacks. It stores per-sample results and supports recommendation selection and project approved model promotion.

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
| GET | `/api/orgs/:orgId/benchmarks/:runId/stream` | **(Planned)** SSE for live status/trace — see realtime module plan |
| GET | `/api/orgs/:orgId/benchmarks/:evalId/export` | Export benchmark report |
| POST | `/api/orgs/:orgId/benchmarks/:evalId/share` | Share results with users/teams |

## Internal API (Execution Plane → Control Plane)

Token-gated with **`INTERNAL_SERVICE_TOKEN`** (bearer). Payloads validate against [`contracts/`](../../../contracts/).

| Method | Path | Body schema (conceptual) |
| --- | --- | --- |
| POST | `/api/internal/benchmarks/:runId/status` | `ExecutionStatusUpdate` |
| POST | `/api/internal/benchmarks/:runId/trace` | Batched `TraceEvent` |
| POST | `/api/internal/benchmarks/:runId/result` | `BenchmarkResult` (idempotent apply) |

## Collections

| Collection | Access | Purpose |
| --- | --- | --- |
| `benchmarks` | Read/Write | Benchmark run records, status, `progress`, recommendations |
| `benchmarkResults` | Read/Write | Per-sample scores and model responses |
| `projects` | Read | Parent project and its compliance requirements |
| `goldenDatasets` | Read | Dataset samples / refs for execution |
| `stagedModels` | Read | Staged model metadata for requests and reporting |
| `traces` / `traceEvents` | Read/Write | **(Planned)** trace metadata store — see trace-metadata module |

## Dependencies

| Dependency | Purpose |
| --- | --- |
| Project / Benchmark Scenarios / Golden Dataset / Prompts / Model Registry | Parent project, the benchmark's own scenario, dataset and prompt from the same project, and inputs for `EvalRunRequest` |
| **cross-service-contracts** | Zod parsers for wire payloads (`EvalRunRequest`, callbacks) |
| **benchmark-backend-client** | HTTP submit, poll, and cancel. Base URL resolves `BENCHMARK_BACKEND_URL` before `EXECUTION_PLANE_URL`. |
| Billing | Credits / tier limits |
| Audit | Creation, completion, sharing |
| **Project module** | `POST /projects/:projectId/accept-benchmark` writes `approvedModel` on the benchmark; a later approval for the same project and scenario sets `supersededAt` / `supersededBy` on the earlier one |
| **Drift module** | Reads `triggeredByDriftAlertId` on benchmark creation when a drift re-evaluate flow creates the benchmark |
| **realtime** | **(Planned)** SSE bus for live UI |
| **trace-metadata** | **(Planned)** persist trace events |
| **metrics-aggregation** | **(Planned)** rollups and trend queries |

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
- **Statuses:** `queued` → `running` → `completed` | `failed` | `cancelled`. Transitions are monotonic; callback handlers reject regressions (**409**) where specified.
- **Run response:** `POST .../run` returns **202** with **`runId`**; clients poll benchmark status or subscribe via realtime when available.
- **`progress`:** `{ completed, total }` updated from status callbacks.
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
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | Shared contract parsers |
| `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/...` | Org-scoped routes |
| `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/...` | Callback routes |

## Application Use Cases

- **UC-1.4:** Run Multi-Dimensional Model Analysis
- **UC-1.5:** Get Three-Tier Recommendations
- **UC-1.7:** Run Custom Benchmark Against Golden Dataset (model selection or all matching scenario models)
- **UC-1.8:** Share and Export Benchmark Results
- **UC-1.9:** View Decision History
