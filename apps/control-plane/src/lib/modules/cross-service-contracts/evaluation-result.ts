import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Control Plane (final result envelope).
 * Mirrors `contracts/evaluation-result.schema.json` ($id v1).
 *
 * Posted exactly once per run; the receiving handler is idempotent — calling
 * it twice with the same body is safe (results are upserted by composite key).
 */
export const EvaluationResultStatusSchema = z.enum([
  "completed",
  "failed",
  "cancelled",
]);
export type EvaluationResultStatus = z.infer<typeof EvaluationResultStatusSchema>;

const KnownMetricsSchema = z
  .object({
    tool_accuracy: z.number().min(0).max(1).optional(),
    completion_rate: z.number().min(0).max(1).optional(),
    task_success_rate: z.number().min(0).max(1).optional(),
  })
  .catchall(z.number());

const ErrorDetailSchema = z
  .object({
    code: z.string(),
    message: z.string(),
  })
  .passthrough();

export const EvaluationResultSchema = z
  .object({
    run_id: z.string().min(1),
    status: EvaluationResultStatusSchema,
    metrics: KnownMetricsSchema,
    summary: z.record(z.string(), z.unknown()).optional(),
    recommendations: z.record(z.string(), z.unknown()).optional(),
    trace_id: z.string().optional(),
    error_details: z.record(z.string(), ErrorDetailSchema).optional(),
  })
  .strict();

export type EvaluationResult = z.infer<typeof EvaluationResultSchema>;

export function parseEvaluationResult(input: unknown): EvaluationResult {
  const result = EvaluationResultSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("EvaluationResult", result.error, input);
  }
  return result.data;
}

export function safeParseEvaluationResult(input: unknown) {
  return EvaluationResultSchema.safeParse(input);
}
