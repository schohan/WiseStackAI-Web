/**
 * Cross-service contracts (TS bindings).
 *
 * Exposes typed, runtime-validated payloads matching the canonical JSON
 * Schemas in `contracts/`. See `design.md` and `contracts/README.md`.
 *
 * Hard rule: this module must not import from `evaluation.schema.ts` or any
 * storage-shape module. Wire format and storage stay independent.
 */

export { ContractValidationError } from "./errors";

export {
  EvalRunRequestSchema,
  parseEvalRunRequest,
  safeParseEvalRunRequest,
  type EvalRunRequest,
} from "./eval-run-request";

export {
  ExecutionStatusSchema,
  ExecutionStatusUpdateSchema,
  parseExecutionStatusUpdate,
  safeParseExecutionStatusUpdate,
  type ExecutionStatus,
  type ExecutionStatusUpdate,
} from "./execution-status-update";

export {
  TraceEventSchema,
  TraceEventTypeSchema,
  parseTraceEvent,
  safeParseTraceEvent,
  type TraceEvent,
  type TraceEventType,
} from "./trace-event";

export {
  ToolCallPayloadSchema,
  parseToolCallPayload,
  safeParseToolCallPayload,
  type ToolCallPayload,
} from "./tool-call-payload";

export {
  ToolResultPayloadSchema,
  parseToolResultPayload,
  safeParseToolResultPayload,
  type ToolResultPayload,
} from "./tool-result-payload";

export {
  EvaluationResultSchema,
  EvaluationResultStatusSchema,
  parseEvaluationResult,
  safeParseEvaluationResult,
  type EvaluationResult,
  type EvaluationResultStatus,
} from "./evaluation-result";

export {
  SandboxSpawnRequestSchema,
  SandboxLimitsSchema,
  SandboxToolEntrySchema,
  parseSandboxSpawnRequest,
  safeParseSandboxSpawnRequest,
  type SandboxSpawnRequest,
  type SandboxLimits,
  type SandboxToolEntry,
} from "./sandbox-spawn-request";
