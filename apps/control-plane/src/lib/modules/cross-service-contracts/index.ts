/**
 * Cross-service contracts (TS bindings).
 *
 * Exposes typed, runtime-validated payloads matching the canonical JSON
 * Schemas in `contracts/`. See `design.md` and `contracts/README.md`.
 *
 * Hard rule: this module must not import from `benchmark.schema.ts` or any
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
  BenchmarkResultSchema,
  BenchmarkResultStatusSchema,
  parseBenchmarkResult,
  safeParseBenchmarkResult,
  type BenchmarkResult,
  type BenchmarkResultStatus,
} from "./benchmark-result";

export {
  GoldenSynthesisRequestSchema,
  GoldenSynthesisOptionsSchema,
  GoldenSynthesisDocumentRefSchema,
  parseGoldenSynthesisRequest,
  safeParseGoldenSynthesisRequest,
  type GoldenSynthesisRequest,
} from "./golden-synthesis-request";

export {
  GoldenSynthesisResultSchema,
  GoldenDraftSampleSchema,
  parseGoldenSynthesisResult,
  safeParseGoldenSynthesisResult,
  type GoldenSynthesisResult,
  type GoldenDraftSample,
} from "./golden-synthesis-result";

export {
  GoldenSynthesisStatusSchema,
  SynthesisStatusSchema,
  parseGoldenSynthesisStatus,
  safeParseGoldenSynthesisStatus,
  type GoldenSynthesisStatus,
  type SynthesisStatus,
} from "./golden-synthesis-status";

export {
  QuickCompareRunRequestSchema,
  QuickCompareRunModelSchema,
  parseQuickCompareRunRequest,
  safeParseQuickCompareRunRequest,
  type QuickCompareRunRequest,
} from "./quick-compare-run-request";

export {
  QuickCompareRunStatusSchema,
  parseQuickCompareRunStatus,
  safeParseQuickCompareRunStatus,
  type QuickCompareRunStatus,
} from "./quick-compare-run-status";

export {
  QuickCompareRunResultSchema,
  QuickCompareRunOutputSchema,
  parseQuickCompareRunResult,
  safeParseQuickCompareRunResult,
  type QuickCompareRunResult,
  type QuickCompareRunOutput,
} from "./quick-compare-run-result";

export {
  QuickCompareStatusCallbackSchema,
  parseQuickCompareStatusCallback,
  type QuickCompareStatusCallback,
} from "./quick-compare-status-callback";
