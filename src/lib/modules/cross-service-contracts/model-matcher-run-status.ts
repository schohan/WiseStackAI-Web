import { z } from "zod";
import { ContractValidationError } from "./errors";
import { ExecutionStatusSchema } from "./execution-status-update";

/**
 * Wire format: Execution Plane status for Model Trial jobs.
 * Mirrors `contracts/trial-run-status.schema.json` ($id v1).
 */
export const TrialRunStatusSchema = z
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

export type TrialRunStatus = z.infer<typeof TrialRunStatusSchema>;

export function parseTrialRunStatus(input: unknown): TrialRunStatus {
  const result = TrialRunStatusSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("TrialRunStatus", result.error, input);
  }
  return result.data;
}

export function safeParseTrialRunStatus(input: unknown) {
  return TrialRunStatusSchema.safeParse(input);
}
