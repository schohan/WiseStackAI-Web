# Module: trace-metadata

> **Archived 2026-12-12.** Never built. Written when jobs ran in the Python execution plane, which was removed on 2026-12-11; the code paths and HTTP calls it names do not exist. Jobs now run in the TypeScript worker from the MongoDB `jobQueue` collection ([job lifecycle](../../02-architecture/05-eval-pipeline.md)).

## Responsibility

Persist and index per-benchmark **trace metadata** — every tool call, tool result, agent message, error, and state update produced by an agent run. Provides query and stream APIs for the UI's trace viewer and diff viewer.

Full trace payloads (long tool outputs, raw model responses) may eventually live in object storage; this module starts MongoDB-only and abstracts the storage backend behind a repository.

## Position in the architecture

```
Sandbox Runtime ──TraceEvent──► Execution Plane ──HTTP─►  Control Plane
                                                              │
                                                              ▼
                                                  TraceMetadataService.recordEvent
                                                              │
                                                              ├──► traces collection (run-level summary)
                                                              ├──► traceEvents collection (one doc per event)
                                                              └──► RealtimeEventBus.publish(runId, event)  → SSE clients
```

## Dependencies

| Dependency | Use |
|------------|-----|
| MongoDB native driver | Storage |
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | `TraceEvent` parser |
| `apps/control-plane/src/lib/modules/realtime/` | Publish events for live UI |
| `apps/control-plane/src/lib/modules/audit/` | Optional: count-only audit hook on bulk trace ingest |

## Consumers

- `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/trace.ts` — POST endpoint hit by the Execution Plane to persist events.
- `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/trace.ts` — GET endpoint for the UI to fetch full trace.
- `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/trace/diff.ts` — GET endpoint comparing expected vs actual trace.
- `apps/control-plane/src/lib/features/benchmarks/ui/trace/` Svelte components.

## File Layout

```
apps/control-plane/src/lib/modules/trace-metadata/
├── design.md                       # this file
├── index.ts                        # barrel
├── trace-metadata.schema.ts        # TraceDocument + TraceEventDocument + DiffResult
├── trace-metadata.repository.ts    # TraceMetadataRepository
├── trace-metadata.service.ts       # TraceMetadataService
├── trace-diff.ts                   # pure functions: diffTraces(expected, actual, mode)
└── __tests__/
    ├── trace-metadata.service.test.ts
    └── trace-diff.test.ts
```

## Storage Shape

### `traces` collection (one doc per benchmark run)

```ts
interface TraceDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  benchmarkId: ObjectId;
  runId: string;            // matches EvalRunRequest.run_id
  modelId: ObjectId;
  sampleIndex: number;
  runIndex: number;         // for runsPerSample > 1
  startedAt: Date;
  completedAt?: Date;
  status: "running" | "completed" | "failed" | "cancelled";
  eventCount: number;       // denormalized for cheap listing
  toolCallCount: number;    // denormalized for cheap rankings
  errorCount: number;
  totalLatencyMs?: number;
  createdAt: Date;
  updatedAt: Date;
}
```

### `traceEvents` collection (one doc per event)

```ts
interface TraceEventDocument {
  _id: ObjectId;
  organizationId: ObjectId;
  traceId: ObjectId;
  runId: string;
  sequence: number;         // monotonic per trace
  eventType: TraceEvent["event_type"];
  stepId?: string;
  parentStepId?: string;
  timestamp: Date;
  payload: Record<string, unknown>;
  createdAt: Date;
}
```

### Indexes

- `traces`: `{ organizationId: 1, benchmarkId: 1, modelId: 1, sampleIndex: 1, runIndex: 1 }` unique.
- `traceEvents`: `{ traceId: 1, sequence: 1 }` unique; `{ runId: 1, timestamp: 1 }` for streaming queries.

## Public API

### `TraceMetadataService`

```ts
class TraceMetadataService {
  constructor(db: Db, orgId: ObjectId);

  /** Idempotent: creates trace doc on first event; appends event with monotonic sequence. */
  recordEvent(runId: string, event: TraceEvent): Promise<{ traceId: ObjectId; sequence: number }>;

  /** Bulk variant for batch ingestion from the Execution Plane (~100 events at a time). */
  recordEvents(runId: string, events: TraceEvent[]): Promise<{ traceId: ObjectId; inserted: number }>;

  /** Mark a trace as terminal. Updates `traces.status`, `completedAt`, `totalLatencyMs`. */
  finalize(runId: string, status: "completed" | "failed" | "cancelled"): Promise<void>;

  /** Fetch full trace for one (model, sample, run). */
  getTrace(input: { benchmarkId: ObjectId; modelId: ObjectId; sampleIndex: number; runIndex?: number }): Promise<{ trace: TraceDocument; events: TraceEventDocument[] } | null>;

  /** Fetch all traces for a benchmark, lightweight (summary only). */
  listTraces(benchmarkId: ObjectId): Promise<TraceDocument[]>;

  /** Compare two traces (expected vs actual) and produce a DiffResult. */
  diff(input: { expected: TraceEventDocument[]; actual: TraceEventDocument[]; mode: "ordered" | "flexible" | "dag" }): DiffResult;
}
```

### `TraceMetadataRepository`

```ts
class TraceMetadataRepository {
  constructor(db: Db, orgId: ObjectId);
  findOrCreateTrace(input: { runId: string; benchmarkId: ObjectId; modelId: ObjectId; sampleIndex: number; runIndex: number }): Promise<TraceDocument>;
  insertEvents(traceId: ObjectId, events: Omit<TraceEventDocument, "_id" | "createdAt">[]): Promise<number>;
  updateTraceStats(traceId: ObjectId, delta: { eventCount?: number; toolCallCount?: number; errorCount?: number }): Promise<void>;
  finalizeTrace(traceId: ObjectId, status: TraceDocument["status"], completedAt: Date, totalLatencyMs?: number): Promise<void>;
  getEventsByTrace(traceId: ObjectId, opts?: { fromSequence?: number; limit?: number }): Promise<TraceEventDocument[]>;
}
```

### `trace-diff.ts`

```ts
type DiffEntry =
  | { kind: "missing"; expected: TraceEventDocument }
  | { kind: "extra"; actual: TraceEventDocument }
  | { kind: "argument_mismatch"; expected: TraceEventDocument; actual: TraceEventDocument; path: string }
  | { kind: "order_mismatch"; expected: TraceEventDocument; actual: TraceEventDocument };

interface DiffResult {
  mode: "ordered" | "flexible" | "dag";
  totalExpected: number;
  totalActual: number;
  matched: number;
  entries: DiffEntry[];
  toolAccuracy: number;     // matched / totalExpected (or DAG-aware variant)
}

function diffTraces(input: { expected: TraceEventDocument[]; actual: TraceEventDocument[]; mode: DiffResult["mode"] }): DiffResult;
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `TraceMetadataService` | class | Public service used by API routes and other modules. |
| `TraceMetadataRepository` | class | Mongo data access, scoped by `orgId`. |
| `TraceDocument` / `TraceEventDocument` / `DiffResult` / `DiffEntry` | type | Storage and result shapes. |
| `diffTraces` | fn | Pure diff algorithm; same logic the Python `BenchmarkEngine` uses (kept in sync via shared spec). |
| `TraceNotFoundError` | class | Surface to API routes as 404. |

## Invariants

- Trace ingestion is **idempotent** by `(runId, sequence)`. Replays from the Execution Plane do not duplicate.
- Every event includes `organizationId` for tenant isolation.
- `finalize` is the only path that flips `status` away from `"running"`.
- Trace payloads above a configurable size threshold (default 64 KiB) are truncated with a `_truncated: true` marker; full payload is dropped (Phase 1) or moved to object storage (Phase 2 — out of scope here).

## Test Coverage Goals

- `recordEvent` creates a new trace on first event and appends to existing trace on subsequent events.
- Sequences are monotonically increasing per trace.
- `diffTraces` ordered mode: detects order_mismatch when actual reorders expected.
- `diffTraces` flexible mode: ignores order; detects missing/extra only.
- `diffTraces` argument_mismatch: deep-equals tool arguments and reports the failing JSON path.
