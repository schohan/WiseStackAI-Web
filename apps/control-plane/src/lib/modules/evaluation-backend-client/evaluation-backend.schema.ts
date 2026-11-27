import { z } from "zod";
import { ExecutionStatusSchema } from "../cross-service-contracts/execution-status-update";

/** In-progress jobs send JSON null for fields that are not set yet. */
const optionalText = z
  .string()
  .nullish()
  .transform((value) => value ?? undefined);

function finiteNumber(value: number | null | undefined): number | undefined {
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
}

/**
 * Dataset cases send structured input (RAG `{ query, retrieved_contexts }`,
 * chat messages). The execution plane echoes that value; stored results are text.
 */
export function textFromWire(value: unknown): string {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return "";
  }
}

const wireText = z
  .union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
    z.array(z.unknown()),
    z.record(z.string(), z.unknown()),
  ])
  .transform((value) => textFromWire(value));

const optionalFinite = z
  .number()
  .nullish()
  .transform((value) => finiteNumber(value));

export const EvalJobStatusResponseSchema = z.object({
  job_id: z.string().min(1),
  status: ExecutionStatusSchema,
  progress: z.number().min(0).max(1).optional(),
  message: optionalText,
  started_at: optionalText,
  completed_at: optionalText,
  error_message: optionalText,
});

export type EvalJobStatusResponse = z.infer<typeof EvalJobStatusResponseSchema>;

const BackendResultRowSchema = z.object({
  model_id: z.string(),
  sample_index: z.number(),
  run_index: z.number(),
  case_id: z.string().min(1).optional(),
  case_kind: z.string().min(1).optional(),
  tags: z.array(z.string()).optional(),
  case_metadata: z.record(z.string(), z.unknown()).optional(),
  attempt: z.number().int().min(1).optional(),
  attempt_state: z.enum(["succeeded", "failed", "cancelled"]).optional(),
  attempt_error: z.object({
    code: z.string().optional(),
    message: z.string(),
  }).optional(),
  evaluator_evidence: z.record(z.string(), z.unknown()).optional(),
  input: wireText,
  expected_output: wireText,
  actual_output: wireText,
  scores: z
    .record(z.string(), z.number().nullable())
    .transform((scores) =>
      Object.fromEntries(
        Object.entries(scores).filter(
          (entry): entry is [string, number] =>
            typeof entry[1] === "number" && Number.isFinite(entry[1]),
        ),
      ),
    ),
  metadata: z
    .object({
      latency_ms: z.number().nullish(),
      token_count: z.number().nullish(),
      cost: z.number().nullish(),
      prompt_tokens: optionalFinite,
      completion_tokens: optionalFinite,
      cached_tokens: optionalFinite,
      reasoning_tokens: optionalFinite,
      provider_cost_usd: optionalFinite,
      judge_tokens: optionalFinite,
      finish_reason: optionalText,
      native_finish_reason: optionalText,
      generation_id: optionalText,
      served_model: optionalText,
      provider: optionalText,
    })
    .transform((meta) => {
      const prompt = meta.prompt_tokens;
      const completion = meta.completion_tokens;
      const reported = finiteNumber(meta.token_count);
      const tokenCount =
        reported ??
        (prompt != null || completion != null ? (prompt ?? 0) + (completion ?? 0) : 0);
      return {
        latency_ms: finiteNumber(meta.latency_ms) ?? 0,
        token_count: tokenCount,
        cost: finiteNumber(meta.cost) ?? 0,
        ...(prompt != null ? { prompt_tokens: prompt } : {}),
        ...(completion != null ? { completion_tokens: completion } : {}),
        ...(meta.cached_tokens != null ? { cached_tokens: meta.cached_tokens } : {}),
        ...(meta.reasoning_tokens != null
          ? { reasoning_tokens: meta.reasoning_tokens }
          : {}),
        ...(meta.provider_cost_usd != null
          ? { provider_cost_usd: meta.provider_cost_usd }
          : {}),
        ...(meta.judge_tokens != null ? { judge_tokens: meta.judge_tokens } : {}),
        ...(meta.finish_reason ? { finish_reason: meta.finish_reason } : {}),
        ...(meta.native_finish_reason
          ? { native_finish_reason: meta.native_finish_reason }
          : {}),
        ...(meta.generation_id ? { generation_id: meta.generation_id } : {}),
        ...(meta.served_model ? { served_model: meta.served_model } : {}),
        ...(meta.provider ? { provider: meta.provider } : {}),
      };
    }),
});

export const EvalJobResultsResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.literal("completed"),
  summary: z.object({
    model_results: z.array(
      z.object({
        model_id: z.string(),
        scores: z.record(z.string(), z.number()),
        rank: z.number(),
      }),
    ),
  }),
  results: z.array(BackendResultRowSchema),
});

export type EvalJobResultsResponse = z.infer<typeof EvalJobResultsResponseSchema>;
export type BackendResultRow = z.infer<typeof BackendResultRowSchema>;

export const EvalSubmitResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.string().min(1),
  scenario: z.string().optional(),
  mode: z.string().optional(),
});

export type EvalSubmitResponse = z.infer<typeof EvalSubmitResponseSchema>;

export class EvaluationBackendError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code?: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "EvaluationBackendError";
  }
}
