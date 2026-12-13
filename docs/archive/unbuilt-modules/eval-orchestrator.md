# Module: eval-orchestrator

> **Archived 2026-12-12.** Never built. Written when jobs ran in the Python execution plane, which was removed on 2026-12-11; the code paths and HTTP calls it names do not exist. Jobs now run in the TypeScript worker from the MongoDB `jobQueue` collection ([job lifecycle](../../02-architecture/05-eval-pipeline.md)).

> **Phase 1 (current):** Async benchmark uses `benchmark-backend-client` (removed) — HTTP submit/status/results against `BENCHMARK_BACKEND_URL` (mock in dev). No BullMQ/Redis in this phase.
>
> **Future:** This module may implement the queue-based orchestrator below when product requires BullMQ + push callbacks.

## Responsibility

Owns the **lifecycle of benchmark execution** from the Control Plane's point of view: enqueue runs, dispatch to the Python Execution Plane, monitor status, retry on transient failures, cancel running jobs, and surface progress to the rest of the platform. Replaces the synchronous body of `BenchmarkService.runBenchmark`.

The Control Plane never executes benchmarks itself; this module is the only allowed bridge between the Control Plane and the Execution Plane.

## Position in the architecture

```
BenchmarkService (existing)
    │  enqueue(request)
    ▼
EvalOrchestratorService  ──►  EvalQueue (BullMQ)
                                   │
                                   ▼
                              eval-worker (separate Node process)
                                   │  HTTP POST
                                   ▼
                              ExecutionPlaneClient ──► Python /internal/eval/run
                                                            │
                                                            ▼ (status callback)
                              POST /api/internal/benchmarks/:runId/status
                                   │
                                   ▼
                              EvalOrchestratorService.applyStatusUpdate(...)
                                   │
                                   └──► BenchmarkRepository.updateStatus + saveResults + saveRecommendations
                                        + RealtimeEventBus.publish(runId, statusUpdate)
```

## Dependencies

| Dependency | Use |
|------------|-----|
| `bullmq` + `ioredis` | Job queue |
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | `EvalRunRequest`, `ExecutionStatusUpdate`, `BenchmarkResult` types + parsers |
| `apps/control-plane/src/lib/modules/benchmarks/benchmark.repository.ts` | Update status, save results/recommendations, refund credits |
| `apps/control-plane/src/lib/modules/billing/billing.repository.ts` | Refund on failure (already wired into `BenchmarkService`; call site moves here) |
| `apps/control-plane/src/lib/modules/audit/audit.repository.ts` | Audit `benchmark.run`, `benchmark.complete`, `benchmark.fail`, `benchmark.cancel` |
| `apps/control-plane/src/lib/modules/realtime/` | Publish status updates to subscribed clients |
| `apps/control-plane/src/lib/config.ts` | `REDIS_URL`, `EXECUTION_PLANE_URL`, `INTERNAL_SERVICE_TOKEN` |

## Consumers

- `apps/control-plane/src/lib/modules/benchmarks/benchmark.service.ts` — calls `EvalOrchestratorService.enqueue` from `runBenchmark`.
- `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/status.ts` — calls `EvalOrchestratorService.applyStatusUpdate`.
- `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/result.ts` — calls `EvalOrchestratorService.applyResult`.
- `scripts/eval-worker.ts` — instantiates `EvalQueueWorker` to consume jobs.
- `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId].ts` (DELETE) — calls `EvalOrchestratorService.cancel`.

## File Layout

```
apps/control-plane/src/lib/modules/eval-orchestrator/
├── design.md                         # this file
├── index.ts                          # barrel
├── eval-orchestrator.schema.ts       # internal types (JobPayload, JobMeta, queue names, errors)
├── eval-orchestrator.service.ts      # EvalOrchestratorService (the public entry point)
├── eval-queue.ts                     # EvalQueue (producer) + EvalQueueWorker (consumer)
├── execution-plane.client.ts         # ExecutionPlaneClient (HTTP to Python)
├── status-monitor.ts                 # StatusMonitor (timeouts, stuck-job detection)
└── __tests__/
    ├── eval-orchestrator.service.test.ts
    ├── eval-queue.test.ts
    └── execution-plane.client.test.ts
```

## Public API

### `EvalOrchestratorService`

```ts
class EvalOrchestratorService {
  constructor(db: Db, orgId: ObjectId, deps?: { queue?: EvalQueue; client?: ExecutionPlaneClient });

  /** Enqueue a new benchmark run. Builds the EvalRunRequest from the benchmark document.
   *  Returns immediately with the run_id; downstream worker dispatches to Python. */
  enqueue(input: { benchmarkId: ObjectId; actorId: ObjectId; headers: Headers }): Promise<{ runId: string }>;

  /** Apply a status update from the Execution Plane. Validates monotonicity, updates DB,
   *  publishes to the realtime bus, audits state transitions. */
  applyStatusUpdate(runId: string, update: ExecutionStatusUpdate): Promise<void>;

  /** Apply the final result envelope. Persists results, summary, recommendations.
   *  Triggers the completion audit log. Refunds credits on `failed`. */
  applyResult(runId: string, result: BenchmarkResult): Promise<void>;

  /** Cancel a queued/running benchmark. Removes from BullMQ if not yet picked up,
   *  otherwise asks the Execution Plane to cancel via POST /internal/eval/cancel. */
  cancel(input: { benchmarkId: ObjectId; actorId: ObjectId; headers: Headers }): Promise<void>;

  /** Best-effort liveness check used by health endpoints. */
  health(): Promise<{ queue: "ok" | "degraded"; executionPlane: "ok" | "down" }>;
}
```

### `EvalQueue` / `EvalQueueWorker`

```ts
class EvalQueue {
  constructor(redisUrl: string);
  add(job: EvalRunRequest): Promise<{ jobId: string }>;
  remove(runId: string): Promise<boolean>;
  getStatus(runId: string): Promise<"waiting" | "active" | "completed" | "failed" | "delayed" | "unknown">;
  close(): Promise<void>;
}

class EvalQueueWorker {
  constructor(redisUrl: string, deps: { client: ExecutionPlaneClient; orchestratorFactory: (orgId: ObjectId) => EvalOrchestratorService });

  /** Long-running consumer loop. Each job is dispatched to the Execution Plane via HTTP.
   *  Worker handles retry policy (max_retries, exponential backoff) and dead-lettering. */
  start(): Promise<void>;
  stop(): Promise<void>;
}
```

### `ExecutionPlaneClient`

```ts
class ExecutionPlaneClient {
  constructor(baseUrl: string, internalToken: string);

  /** POST /internal/eval/run — fire-and-poll: returns immediately, status arrives via callback. */
  dispatch(request: EvalRunRequest): Promise<{ accepted: true }>;

  /** POST /internal/eval/cancel — best-effort. */
  cancel(runId: string): Promise<{ cancelled: boolean }>;

  /** GET /internal/eval/status/:run_id — last-known status; used by stuck-job detection. */
  pollStatus(runId: string): Promise<ExecutionStatusUpdate>;
}
```

### `StatusMonitor`

```ts
class StatusMonitor {
  constructor(deps: { repo: BenchmarkRepository; client: ExecutionPlaneClient });

  /** Periodically scan running benchmarks whose lastUpdatedAt is older than threshold;
   *  poll the Execution Plane to reconcile. Stuck jobs flip to `failed` after grace period. */
  scan(): Promise<{ checked: number; reconciled: number; stuck: number }>;
}
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `EvalOrchestratorService` | class | Top-level entry point; everything in this module flows through it. |
| `EvalQueue` | class | BullMQ producer wrapper. |
| `EvalQueueWorker` | class | BullMQ consumer; dispatches to Python. |
| `ExecutionPlaneClient` | class | HTTP client for the Python service. |
| `StatusMonitor` | class | Reconciles stuck/lost runs. |
| `JobPayload` | type | The exact BullMQ job shape (= `EvalRunRequest` + a few orchestrator-only meta fields like `actorId`, `attempt`). |
| `OrchestratorError` | class | Base error type; subclasses: `JobEnqueueError`, `ExecutionPlaneUnavailableError`, `StatusMonotonicityError`, `RunNotFoundError`. |

## Status Transitions Owned Here

| From | To | Trigger |
|------|----|---------|
| (new) | `queued` | `enqueue()` called |
| `queued` | `running` | first `applyStatusUpdate({ status: "running" })` |
| `running` | `completed` | `applyResult({ status: "completed" })` |
| `running` | `failed` | `applyResult({ status: "failed" })` or `applyStatusUpdate({ status: "failed" })` or stuck-job watchdog |
| `queued` / `running` | `cancelled` | `cancel()` called |

Out-of-order updates are rejected with `StatusMonotonicityError`.

## Invariants

- Module is **stateless** with respect to benchmark business rules — those still live in `BenchmarkService` and `BenchmarkRepository`. This module is plumbing.
- Every status change writes one audit log entry.
- Every status change publishes to `RealtimeEventBus` so the UI can react in real time.
- `applyResult` is idempotent — calling it twice with the same result is safe (results upserted by `(runId, modelId, sampleIndex, runIndex)`).

## Test Coverage Goals

- `enqueue` builds a valid `EvalRunRequest` (parsed by `cross-service-contracts`).
- `applyStatusUpdate` rejects non-monotonic updates.
- `applyResult` is idempotent.
- `cancel` removes a `queued` job from BullMQ without touching Python.
- `cancel` calls `ExecutionPlaneClient.cancel` for `running` jobs.
- `StatusMonitor` flips a job whose `executionPlane.pollStatus` returns `failed` to `failed` and refunds credits.
