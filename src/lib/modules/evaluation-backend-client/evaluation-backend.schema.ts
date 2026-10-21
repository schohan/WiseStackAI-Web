import { z } from "zod";
import { ExecutionStatusSchema } from "../cross-service-contracts/execution-status-update";

export const EvalJobStatusResponseSchema = z.object({
  job_id: z.string().min(1),
  status: ExecutionStatusSchema,
  progress: z.number().min(0).max(1).optional(),
  message: z.string().optional(),
  started_at: z.string().optional(),
  completed_at: z.string().optional(),
  error_message: z.string().optional(),
});

export type EvalJobStatusResponse = z.infer<typeof EvalJobStatusResponseSchema>;

const BackendResultRowSchema = z.object({
  model_id: z.string(),
  sample_index: z.number(),
  run_index: z.number(),
  input: z.string(),
  expected_output: z.string(),
  actual_output: z.string(),
  scores: z.record(z.number()),
  metadata: z.object({
    latency_ms: z.number(),
    token_count: z.number(),
    cost: z.number(),
    prompt_tokens: z.number().optional(),
    completion_tokens: z.number().optional(),
    cached_tokens: z.number().optional(),
    reasoning_tokens: z.number().optional(),
    provider_cost_usd: z.number().optional(),
    finish_reason: z.string().optional(),
    native_finish_reason: z.string().optional(),
    generation_id: z.string().optional(),
    served_model: z.string().optional(),
    provider: z.string().optional(),
  }),
});

export const EvalJobResultsResponseSchema = z.object({
  job_id: z.string().min(1),
  status: z.literal("completed"),
  summary: z.object({
    model_results: z.array(
      z.object({
        model_id: z.string(),
        scores: z.record(z.number()),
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
