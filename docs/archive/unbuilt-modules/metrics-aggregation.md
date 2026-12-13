# Module: metrics-aggregation

> **Archived 2026-12-12.** Never built. Written when jobs ran in the Python execution plane, which was removed on 2026-12-11; the code paths and HTTP calls it names do not exist. Jobs now run in the TypeScript worker from the MongoDB `jobQueue` collection ([job lifecycle](../../02-architecture/05-eval-pipeline.md)).

## Responsibility

Compute and serve **aggregated benchmark metrics** for an organization, project, model, or scenario across time. Powers the dashboards described in §E (Metrics Dashboard) of `eval-requirements.md`: trend analysis, historical comparison, and the "what changed since last run?" view.

The Python Execution Plane computes raw per-run metrics. This module rolls those raw metrics up into time-series, ranked tables, and pareto frontiers consumed by the UI.

## Position in the architecture

```
BenchmarkResult  ──► Control Plane (callback) ──► EvalOrchestratorService.applyResult
                                                         │
                                                         ▼
                                          metricsAggregationService.recordRun(...)
                                                         │
                                                         ├──► metrics_runs (one doc per run × model)
                                                         └──► metrics_rollups (denormalized hourly/daily/weekly buckets)

UI ──► GET /api/orgs/:orgId/metrics?... ──► MetricsAggregationService.queryTrend(...)
```

## Dependencies

| Dependency | Use |
|------------|-----|
| MongoDB native driver | Storage |
| `apps/control-plane/src/lib/modules/benchmarks/` | Read benchmark summary on aggregation |
| `apps/control-plane/src/lib/modules/model-registry/` | Resolve `modelId` → display name + provider |
| `apps/control-plane/src/lib/modules/eval-orchestrator/` | Hook called from `applyResult` to record metrics |

## Consumers

- `apps/control-plane/src/pages/api/orgs/[orgId]/metrics/index.ts` — list / filter / time-range queries.
- `apps/control-plane/src/pages/api/orgs/[orgId]/metrics/compare.ts` — diff two runs (POST body: `{ runIdA, runIdB }`).
- `apps/control-plane/src/pages/api/orgs/[orgId]/metrics/trend.ts` — time-series for one model/scenario.
- `apps/control-plane/src/lib/features/benchmarks/ui/metrics/` Svelte components.

## File Layout

```
apps/control-plane/src/lib/modules/metrics-aggregation/
├── design.md                           # this file
├── index.ts
├── metrics.schema.ts                   # MetricsRunDocument, MetricsRollupDocument, query types
├── metrics.repository.ts               # MetricsRepository
├── metrics-aggregation.service.ts      # MetricsAggregationService
├── metrics-rollup.ts                   # pure functions: rollUpToBucket(events, bucket)
├── metrics-compare.ts                  # pure functions: compareRuns(runA, runB)
└── __tests__/
    ├── metrics-aggregation.service.test.ts
    └── metrics-rollup.test.ts
```

## Storage Shape

### `metrics_runs` — one doc per (run, model)

```ts
interface MetricsRunDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  benchmarkId: ObjectId;
  scenarioId?: string;
  modelId: ObjectId;
  providerId: ObjectId;
  metrics: {
    tool_accuracy?: number;
    completion_rate?: number;
    task_success_rate?: number;
    [custom: string]: number | undefined;
  };
  latency: { p50?: number; p95?: number; p99?: number };
  cost: { totalUsd: number; perCallUsd: number };
  sampleCount: number;
  failedSampleCount: number;
  capturedAt: Date;     // when the run completed
  createdAt: Date;
}
```

### `metrics_rollups` — denormalized buckets for cheap trend reads

```ts
interface MetricsRollupDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  bucket: "hour" | "day" | "week";
  bucketStart: Date;
  modelId: ObjectId;
  scenarioId?: string;
  metrics: {
    tool_accuracy: { avg: number; p50: number; p95: number; n: number };
    completion_rate: { avg: number; n: number };
    task_success_rate: { avg: number; n: number };
  };
  latencyMsAvg: number;
  costUsdSum: number;
  runCount: number;
  createdAt: Date;
  updatedAt: Date;
}
```

### Indexes

- `metrics_runs`: `{ organizationId: 1, modelId: 1, capturedAt: -1 }`, `{ benchmarkId: 1 }`, `{ scenarioId: 1, capturedAt: -1 }`.
- `metrics_rollups`: `{ organizationId: 1, bucket: 1, bucketStart: 1, modelId: 1 }` unique.

## Public API

### `MetricsAggregationService`

```ts
class MetricsAggregationService {
  constructor(db: Db, orgId: ObjectId);

  /** Called from EvalOrchestratorService.applyResult on completion.
   *  Inserts into metrics_runs and updates the relevant rollup buckets. */
  recordRun(input: { benchmarkId: ObjectId; result: BenchmarkResult }): Promise<void>;

  /** Time-series for one model (and optional scenario) over a window. */
  queryTrend(input: { modelId: ObjectId; scenarioId?: string; bucket: "hour" | "day" | "week"; from: Date; to: Date }): Promise<MetricsRollupDocument[]>;

  /** Compare two runs side-by-side (table view + delta highlights). */
  compareRuns(input: { runIdA: string; runIdB: string }): Promise<RunComparisonResult>;

  /** Top-N ranking of models for a scenario over a window. */
  rankModels(input: { scenarioId?: string; from: Date; to: Date; metric: keyof MetricsRunDocument["metrics"]; topN: number }): Promise<RankedModelEntry[]>;

  /** "What changed?" view: latest run vs previous run for the same benchmark config. */
  whatChanged(input: { benchmarkId: ObjectId }): Promise<RunComparisonResult | null>;
}
```

### `MetricsRepository`

```ts
class MetricsRepository {
  constructor(db: Db, orgId: ObjectId);
  insertRun(doc: Omit<MetricsRunDocument, "_id" | "createdAt">): Promise<MetricsRunDocument>;
  upsertRollup(input: { bucket: "hour" | "day" | "week"; bucketStart: Date; modelId: ObjectId; scenarioId?: string; runDoc: MetricsRunDocument }): Promise<void>;
  findRunsByBenchmark(benchmarkId: ObjectId): Promise<MetricsRunDocument[]>;
  findRollups(input: { modelId: ObjectId; scenarioId?: string; bucket: "hour" | "day" | "week"; from: Date; to: Date }): Promise<MetricsRollupDocument[]>;
  findLatestTwoRuns(benchmarkId: ObjectId): Promise<MetricsRunDocument[]>;
}
```

### `metrics-rollup.ts`

```ts
function bucketOf(date: Date, bucket: "hour" | "day" | "week"): Date;
function mergeRollup(existing: MetricsRollupDocument, run: MetricsRunDocument): MetricsRollupDocument;
```

### `metrics-compare.ts`

```ts
interface RunComparisonResult {
  runA: MetricsRunDocument[];
  runB: MetricsRunDocument[];
  deltas: Array<{
    modelId: string;
    metric: string;
    a: number;
    b: number;
    deltaAbs: number;
    deltaPct: number;
    direction: "improved" | "regressed" | "neutral";
  }>;
}

function compareRuns(runA: MetricsRunDocument[], runB: MetricsRunDocument[]): RunComparisonResult;
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `MetricsAggregationService` | class | Public service. |
| `MetricsRepository` | class | Mongo data access. |
| `MetricsRunDocument` / `MetricsRollupDocument` | type | Storage shapes. |
| `RunComparisonResult` / `RankedModelEntry` | type | Result shapes. |
| `bucketOf` / `mergeRollup` | fn | Pure utilities. |
| `compareRuns` | fn | Pure compare. |
| `MetricsRunNotFoundError` | class | 404 surface for routes. |

## Invariants

- `recordRun` is idempotent by `benchmarkId + modelId`. Replays update existing docs in place.
- All rollups are recomputable from `metrics_runs` — a recovery script (`scripts/rebuild-metrics-rollups.ts`) wipes and re-derives them.
- Cost/latency aggregations use weighted averages by `sampleCount`.
- Module never reads from the `benchmarks` collection directly except via the `BenchmarkRepository` (no cross-module raw queries).

## Test Coverage Goals

- `recordRun` populates both `metrics_runs` and the correct hourly/daily/weekly rollups.
- `queryTrend` returns time-bucketed data correctly even with sparse runs.
- `compareRuns` highlights regressions when metric in B drops vs A.
- `whatChanged` returns `null` when only one run exists for a benchmark.
- Replay safety: calling `recordRun` twice with the same `(benchmarkId, modelId)` does not double-count.
