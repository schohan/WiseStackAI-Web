import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Control Plane (status callbacks).
 * Mirrors `contracts/execution-status-update.schema.json` ($id v1).
 *
 * Status transitions are monotonic; the Control Plane rejects regressions
 * with HTTP 409 (StatusMonotonicityError).
 */
export const ExecutionStatusSchema = z.enum([
  "queued",
  "running",
  "completed",
  "failed",
  "cancelled",
]);
export type ExecutionStatus = z.infer<typeof ExecutionStatusSchema>;

export const ExecutionStatusUpdateSchema = z
  .object({
    run_id: z.string().min(1),
    status: ExecutionStatusSchema,
    progress: z.number().min(0).max(1).optional(),
    message: z.string().optional(),
    timestamp: z.string().datetime({ offset: true }).optional(),
  })
  .strict();

export type ExecutionStatusUpdate = z.infer<typeof ExecutionStatusUpdateSchema>;

export function parseExecutionStatusUpdate(input: unknown): ExecutionStatusUpdate {
  const result = ExecutionStatusUpdateSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError(
      "ExecutionStatusUpdate",
      result.error,
      input,
    );
  }
  return result.data;
}

export function safeParseExecutionStatusUpdate(input: unknown) {
  return ExecutionStatusUpdateSchema.safeParse(input);
}
