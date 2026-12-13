# Module: realtime

> **Archived 2026-12-12.** Never built. Written when jobs ran in the Python execution plane, which was removed on 2026-12-11; the code paths and HTTP calls it names do not exist. Jobs now run in the TypeScript worker from the MongoDB `jobQueue` collection ([job lifecycle](../../02-architecture/05-eval-pipeline.md)).

## Responsibility

Push **live benchmark progress and trace events** from the Control Plane to authenticated browser clients. Provides Server-Sent Events (SSE) by default; WebSockets are reserved for bi-directional cancel/pause messaging in a later phase.

This is the only path by which the UI sees benchmark state changes without polling.

## Position in the architecture

```
EvalOrchestratorService.applyStatusUpdate
TraceMetadataService.recordEvent           ──► RealtimeEventBus.publish(runId, event)
                                                          │
                                                          ▼
                                                In-process EventEmitter
                                                          │
                                                          ▼
                            SSE handler                   WebSocket handler
                            (GET /api/orgs/:orgId/        (future; cancel/pause from UI)
                             benchmarks/:runId/stream)
                                  │
                                  ▼
                           Browser EventSource
                                  │
                                  ▼
                Svelte 5 components: BenchmarkResultsDashboard, TraceViewer
```

## Dependencies

| Dependency | Use |
|------------|-----|
| Astro API route runtime | SSE = a `Response` with `Content-Type: text/event-stream` and a streamed body |
| `apps/control-plane/src/lib/middleware/` | Session + tenant middleware (subscription is org-scoped) |
| `apps/control-plane/src/lib/modules/cross-service-contracts/` | `ExecutionStatusUpdate` and `TraceEvent` shapes for serialization |
| `apps/control-plane/src/lib/modules/eval-orchestrator/` | Calls `RealtimeEventBus.publish` from `applyStatusUpdate` and `applyResult` |
| `apps/control-plane/src/lib/modules/trace-metadata/` | Calls `RealtimeEventBus.publish` from `recordEvent` |

> **Multi-process note.** The default in-process `EventEmitter` works while the web container is single-instance. For horizontally-scaled deployments, the bus must be replaced with a Redis pub/sub implementation (interface stays identical). The interface is designed for that swap.

## Consumers

- `apps/control-plane/src/pages/api/orgs/[orgId]/benchmarks/[benchmarkId]/stream.ts` — SSE handler.
- `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/status.ts` — publishes after persisting status.
- `apps/control-plane/src/pages/api/internal/benchmarks/[runId]/trace.ts` — publishes after persisting trace events.
- Any Svelte 5 component that subscribes via `EventSource` (typed via `apps/control-plane/src/lib/realtime-client.ts` — small client helper, lives outside this module).

## File Layout

```
apps/control-plane/src/lib/modules/realtime/
├── design.md                       # this file
├── index.ts
├── realtime.schema.ts              # RealtimeEventEnvelope, ChannelKey types, errors
├── event-bus.ts                    # RealtimeEventBus (in-process default + interface for swap)
├── sse.handler.ts                  # makeSseResponse(channel) — Astro endpoint helper
├── websocket.gateway.ts            # WebSocketGateway (placeholder; phase E2)
├── client-helpers.ts               # subscribeToRunStream(runId) — re-exported via top-level lib
└── __tests__/
    ├── event-bus.test.ts
    └── sse.handler.test.ts
```

## Public API

### `RealtimeEventBus`

```ts
type RealtimeEventEnvelope =
  | { kind: "status"; runId: string; payload: ExecutionStatusUpdate }
  | { kind: "trace"; runId: string; payload: TraceEvent }
  | { kind: "result"; runId: string; payload: { benchmarkId: string } }; // hint to clients to refetch

type ChannelKey = `run:${string}`;

interface RealtimeEventBus {
  publish(channel: ChannelKey, envelope: RealtimeEventEnvelope): void;
  subscribe(channel: ChannelKey, listener: (envelope: RealtimeEventEnvelope) => void): () => void;
  // Cleanup helper for tests.
  reset(): void;
}

class InProcessRealtimeEventBus implements RealtimeEventBus { /* default */ }
class RedisRealtimeEventBus implements RealtimeEventBus { /* future; same interface */ }

export function getRealtimeEventBus(): RealtimeEventBus; // singleton accessor
```

### `sse.handler.ts`

```ts
/** Build a streaming Response for Astro that:
 *  - validates the request session and tenant ctx (caller does this; we accept already-validated ctx),
 *  - subscribes to the channel,
 *  - emits SSE frames as JSON-encoded RealtimeEventEnvelope,
 *  - heartbeats every `heartbeatMs` to keep proxies alive,
 *  - cleans up on client disconnect (AbortSignal).
 */
function makeSseResponse(input: {
  channel: ChannelKey;
  request: Request;
  bus?: RealtimeEventBus;
  heartbeatMs?: number;       // default 15_000
  initialReplay?: RealtimeEventEnvelope[]; // optional snapshot the client gets on connect
}): Response;
```

### `client-helpers.ts`

```ts
/** Browser-side helper. Wraps EventSource and decodes envelopes. */
function subscribeToRunStream(input: {
  orgId: string;
  benchmarkId: string;
  onStatus: (u: ExecutionStatusUpdate) => void;
  onTrace: (e: TraceEvent) => void;
  onResult: (hint: { benchmarkId: string }) => void;
  onError?: (err: Event) => void;
}): { close: () => void };
```

### `WebSocketGateway` (Phase E2; placeholder for now)

```ts
class WebSocketGateway {
  // Future: bi-directional cancel/pause; same auth model as SSE.
}
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `RealtimeEventBus` | interface | Pluggable transport (in-process now, Redis later). |
| `InProcessRealtimeEventBus` | class | Default implementation; `EventEmitter`-backed. |
| `RedisRealtimeEventBus` | class | Stub now; implementation deferred. |
| `getRealtimeEventBus` | fn | Singleton accessor. |
| `makeSseResponse` | fn | The only correct way to build the SSE `Response`. |
| `subscribeToRunStream` | fn | Browser-side `EventSource` wrapper. |
| `WebSocketGateway` | class | Placeholder. |
| `RealtimeEventEnvelope` / `ChannelKey` | type | Wire format for the bus. |

## Invariants

- Channels are scoped per `runId`, never per user. Authorization (does this user belong to this org?) happens in the Astro route **before** the SSE handler is invoked.
- The bus never persists events. Replay (e.g. on client reconnect) is opt-in via `initialReplay` populated from `TraceMetadataService.getTrace`.
- SSE heartbeat frames are `:` comments per the SSE spec — they do not parse as data.
- Event payloads are validated against `cross-service-contracts` before publishing.

## Test Coverage Goals

- `publish` → all subscribers receive the envelope synchronously.
- `subscribe` returns an unsubscribe function that prevents future deliveries.
- `makeSseResponse` emits frames as `data: {...}\n\n`; emits a heartbeat at the configured interval; closes when the request `AbortSignal` fires.
- Client helper decodes envelopes into the correct callback (status / trace / result).
