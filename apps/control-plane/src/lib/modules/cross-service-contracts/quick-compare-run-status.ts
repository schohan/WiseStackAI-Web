import { z } from "zod";
import { ContractValidationError } from "./errors";
import { ExecutionStatusSchema } from "./execution-status-update";

/**
 * Wire format: Execution Plane status for Model Quick Compare jobs.
 * Mirrors `contracts/quick-compare-run-status.schema.json` ($id v1).
 */
export const QuickCompareRunStatusSchema = z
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

export type QuickCompareRunStatus = z.infer<typeof QuickCompareRunStatusSchema>;

export function parseQuickCompareRunStatus(input: unknown): QuickCompareRunStatus {
  const result = QuickCompareRunStatusSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("QuickCompareRunStatus", result.error, input);
  }
  return result.data;
}

export function safeParseQuickCompareRunStatus(input: unknown) {
  return QuickCompareRunStatusSchema.safeParse(input);
}
