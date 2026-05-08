# Mock Execution Plane

A standalone HTTP service that mimics the Python Execution Plane
(`wisestackai-api`) so the web app can be developed and tested without the
Python project running.

> Lives outside `src/` on purpose. The Astro app **must not** import from this
> folder; we rely on a runtime contract via `EXECUTION_PLANE_URL`.

## Run

From the repo root:

```bash
# default port 8001, scenario success-fast
pnpm mock:execution-plane

# alongside the web app
pnpm dev:full
```

## Configuration (env)

| Variable | Default | Purpose |
| --- | --- | --- |
| `MOCK_EXECUTION_PLANE_PORT` | `8001` | Listen port. |
| `MOCK_EXECUTION_PLANE_HOST` | `0.0.0.0` | Bind address. |
| `INTERNAL_SERVICE_TOKEN` | `dev-token` | Shared bearer for `/internal/*` and outbound callbacks. |
| `CONTROL_PLANE_CALLBACK_URL` | `http://localhost:4321` | Where the mock POSTs status / trace / result callbacks. |
| `MOCK_DEFAULT_SCENARIO` | `success-fast` | Used when the request body has no `eval_config.metadata.mock_scenario` override. |
| `MOCK_LOG_LEVEL` | `info` | pino log level. |

## HTTP API

All `/internal/*` routes require `Authorization: Bearer ${INTERNAL_SERVICE_TOKEN}`.

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/healthz` | Liveness; returns `{ status, scenarios }`. |
| `POST` | `/internal/eval/run` | Accepts `EvalRunRequest`. Returns `202 { run_id, scenario }`. |
| `POST` | `/internal/eval/cancel` | `{ run_id }` → `200 { run_id, cancelled }`. |
| `GET` | `/internal/eval/status/:run_id` | Last-known scenario status. |

The mock then POSTs back to the Control Plane:

- `POST {CONTROL_PLANE_CALLBACK_URL}/api/internal/evaluations/:runId/status`
- `POST {CONTROL_PLANE_CALLBACK_URL}/api/internal/evaluations/:runId/trace`
- `POST {CONTROL_PLANE_CALLBACK_URL}/api/internal/evaluations/:runId/result`

## Scenarios

Phase 0 ships only `success-fast` (running → completed in ≈150 ms with deterministic mock metrics). Phase 1 adds `success-slow`, `cancel-while-running`, `fail-invalid-payload`. Phase 2 adds the trace-rich set; Phase 3 adds trend scenarios.

Per-request override: include `eval_config.metadata.mock_scenario: "<name>"` in the `EvalRunRequest`. This metadata field is ignored by the real Python service.

## Independence rules

- No imports from `src/` source code (no Mongo, Redis, Astro).
- Only the zod schemas under `src/lib/modules/cross-service-contracts/` are imported, via the `@contracts` TS path alias. Any drift in wire format breaks the mock first.
- The Astro/web stack must never import from `mocks/`. Enforced by `pnpm check:isolation`.

## Programmatic use (vitest)

```ts
import { startMockForTest } from "../../mocks/execution-plane/src/test-harness";

const mock = await startMockForTest({ scenario: "success-fast" });
try {
  // call mock.url + "/internal/eval/run" with a valid EvalRunRequest
} finally {
  await mock.stop();
}
```

## Limitations

- In-memory state only; lost on restart.
- No retry/backoff on failed callbacks (real Python service will).
- Single-process; not designed for concurrent load > a few hundred runs.
