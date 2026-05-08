# Module: cross-service-contracts

> **Cross-project context:** the JSON Schemas this module reads from are **shared with the Python project** (`wisestackai-api`). Schema changes are reviewed jointly. See [`contracts/README.md`](../../../../contracts/README.md) for the sync workflow and ownership table.

## Responsibility

Single TypeScript module that exposes typed, runtime-validated payloads matching the canonical JSON Schemas in [`contracts/`](../../../../contracts/design.md). Every TS service (Control Plane API, eval-worker, realtime gateway, frontend Svelte islands that decode SSE messages) imports from here.

## Why this module exists separately

`src/lib/modules/evaluations/evaluation.schema.ts` describes the **MongoDB shape** of an evaluation. That shape is similar to but **not the same as** the wire format flowing between services. Conflating them creates two leaks: storage churn forces wire breaks, and wire-format additions force migrations. This module decouples the two.

## Dependencies

- `zod` — runtime validators.
- The JSON Schemas in `contracts/` — checked-in source of truth.
- Build-time: `scripts/contracts-build-ts.ts` reads `contracts/*.schema.json` and either (a) regenerates this module's source or (b) checks that the hand-mirrored types still match (CI gate).

## Consumers

- `src/lib/modules/eval-orchestrator/` — builds `EvalRunRequest`, parses `ExecutionStatusUpdate` and `EvaluationResult`.
- `src/lib/modules/realtime/` — parses `TraceEvent` from SSE/WebSocket pipes.
- `src/pages/api/internal/evaluations/[runId]/status.ts` — validates inbound callbacks from the Execution Plane.
- `src/components/evaluations/trace/` (frontend) — decodes `TraceEvent` for live trace UI.

## File Layout

```
src/lib/modules/cross-service-contracts/
├── design.md                      # this file
├── index.ts                       # barrel re-export
├── eval-run-request.ts            # type + zod schema
├── execution-status-update.ts     # type + zod schema
├── trace-event.ts                 # type + zod schema (with discriminated union on event_type)
├── tool-call-payload.ts           # type + zod schema
├── tool-result-payload.ts         # type + zod schema
├── evaluation-result.ts           # type + zod schema
├── sandbox-spawn-request.ts       # type + zod schema (used by tests + types only; produced by Python)
└── __tests__/
    ├── eval-run-request.test.ts
    ├── execution-status-update.test.ts
    └── trace-event.test.ts
```

## Public API

Each contract file exports:

| Export | Shape | Purpose |
|--------|-------|---------|
| `<Name>Schema` | `z.ZodType<...>` | Runtime parser/validator. |
| `<Name>` | TS type alias | Inferred from the zod schema (`z.infer<typeof Schema>`). |
| `parse<Name>(unknown): <Name>` | function | Throws `ContractValidationError` on invalid input; safe to call on untrusted JSON. |
| `safeParse<Name>(unknown): { success, data?, error? }` | function | Non-throwing variant. |

### Example: `eval-run-request.ts`

```ts
export const EvalRunRequestSchema = z.object({
  run_id: z.string().uuid(),
  dataset: z.object({/* ...normalized dataset shape... */}).passthrough(),
  agent_config: z.object({
    organization_id: z.string(),
    model_id: z.string(),
    provider_id: z.string(),
    inference_settings: z.record(z.unknown()).optional(),
  }),
  eval_config: z.object({
    matching_mode: z.enum(["ordered", "flexible", "dag"]).optional(),
    timeout_seconds: z.number().int().positive().optional(),
    max_retries: z.number().int().min(0).optional(),
    metrics: z.array(z.string()).optional(),
  }).optional(),
});

export type EvalRunRequest = z.infer<typeof EvalRunRequestSchema>;

export function parseEvalRunRequest(input: unknown): EvalRunRequest { /* ... */ }
export function safeParseEvalRunRequest(input: unknown) { /* ... */ }
```

## Class / Function Inventory

| Symbol | Kind | Purpose |
|--------|------|---------|
| `EvalRunRequestSchema` / `EvalRunRequest` / `parseEvalRunRequest` | const + type + fn | Wire format Control Plane → Execution Plane. |
| `ExecutionStatusUpdateSchema` / `ExecutionStatusUpdate` / `parseExecutionStatusUpdate` | const + type + fn | Status callbacks Execution Plane → Control Plane. |
| `TraceEventSchema` / `TraceEvent` / `parseTraceEvent` | const + type + fn | Discriminated union over `event_type`. |
| `ToolCallPayloadSchema` / `ToolCallPayload` / `parseToolCallPayload` | const + type + fn | Nested in `TraceEvent.payload` when `event_type === "tool_call"`. |
| `ToolResultPayloadSchema` / `ToolResultPayload` / `parseToolResultPayload` | const + type + fn | Nested in `TraceEvent.payload` when `event_type === "tool_result"`. |
| `EvaluationResultSchema` / `EvaluationResult` / `parseEvaluationResult` | const + type + fn | Final eval result envelope from Python. |
| `SandboxSpawnRequestSchema` / `SandboxSpawnRequest` / `parseSandboxSpawnRequest` | const + type + fn | Execution Plane → Sandbox; consumed only by tests in TS (real consumer is Python). |
| `ContractValidationError` | class | Wraps zod errors with a `payload` field for logging. |
| `assertContractVersion(payload, expected)` | fn | Soft check on `$schema` URL when present. |

## Invariants

- This module **must not** import from `evaluation.schema.ts` (or any storage-shape module). Wire and storage stay independent.
- Only zod is a runtime dep; no MongoDB / driver imports allowed.
- All schemas use `.strict()` or explicitly `.passthrough()` — never silent extra fields without a comment explaining why.

## Test Coverage Goals

- Round-trip: build a real `EvalRunRequest` in code → `JSON.stringify` → `parseEvalRunRequest` returns the same object.
- Error path: bad inputs throw `ContractValidationError` with the failing path included.
- Cross-language compat: a fixture dir `__tests__/fixtures/` holds JSON files that are also consumed by the Python pytest suite (`services/execution-plane/tests/contracts/`) — both must accept the same fixtures.

## Build Step

`scripts/contracts-build-ts.ts` runs in `pnpm build` and `pnpm test:contracts`. Behaviour:
1. Reads each `contracts/*.schema.json`.
2. Generates a deterministic TS file (alphabetical key order) for each schema.
3. Compares against committed file in this module.
4. Exits non-zero on mismatch with a diff and a `pnpm contracts:write` hint.

This guarantees the JSON Schemas remain the source of truth.
