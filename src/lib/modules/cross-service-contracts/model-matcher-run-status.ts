import { z } from "zod";
import { ContractValidationError } from "./errors";
import { ExecutionStatusSchema } from "./execution-status-update";

/**
 * Wire format: Execution Plane status for Model Model Matcher jobs.
 * Mirrors `contracts/model-matcher-run-status.schema.json` ($id v1).
 */
export const ModelMatcherRunStatusSchema = z
  .object({
    job_id: z.string().min(1),
    status: ExecutionStatusSchema,
    progress: z.number().min(0).max(1).optional(),
    message: z.string().optional(),
    started_at: z.string().optional(),
    completed_at: z.string().optional(),
    error_message: z.string().optional(),
  })
  .strict();

export type ModelMatcherRunStatus = z.infer<typeof ModelMatcherRunStatusSchema>;

export function parseModelMatcherRunStatus(input: unknown): ModelMatcherRunStatus {
  const result = ModelMatcherRunStatusSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("ModelMatcherRunStatus", result.error, input);
  }
  return result.data;
}

export function safeParseModelMatcherRunStatus(input: unknown) {
  return ModelMatcherRunStatusSchema.safeParse(input);
}
