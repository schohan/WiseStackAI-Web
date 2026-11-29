import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Control Plane (final result envelope).
 * Mirrors `contracts/benchmark-result.schema.json` ($id v1).
 *
 * Posted exactly once per run; the receiving handler is idempotent — calling
 * it twice with the same body is safe (results are upserted by composite key).
 */
export const BenchmarkResultStatusSchema = z.enum([
  "completed",
  "failed",
  "cancelled",
]);
export type BenchmarkResultStatus = z.infer<typeof BenchmarkResultStatusSchema>;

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

export const BenchmarkResultSchema = z
  .object({
    run_id: z.string().min(1),
    status: BenchmarkResultStatusSchema,
    metrics: KnownMetricsSchema,
    summary: z.record(z.string(), z.unknown()).optional(),
    recommendations: z.record(z.string(), z.unknown()).optional(),
    trace_id: z.string().optional(),
    error_details: z.record(z.string(), ErrorDetailSchema).optional(),
  })
  .strict();

export type BenchmarkResult = z.infer<typeof BenchmarkResultSchema>;

export function parseBenchmarkResult(input: unknown): BenchmarkResult {
  const result = BenchmarkResultSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("BenchmarkResult", result.error, input);
  }
  return result.data;
}

export function safeParseBenchmarkResult(input: unknown) {
  return BenchmarkResultSchema.safeParse(input);
}
