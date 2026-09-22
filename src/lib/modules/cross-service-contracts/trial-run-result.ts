import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Control Plane trial outputs.
 * Mirrors `contracts/trial-run-result.schema.json` ($id v1).
 */
export const TrialRunOutputSchema = z
  .object({
    inference_id: z.string().min(1),
    text: z.string().optional(),
    latency_ms: z.number().optional(),
    token_count: z.number().int().min(0).optional(),
    error: z.string().optional(),
  })
  .strict();

export const TrialRunResultSchema = z
  .object({
    job_id: z.string().min(1),
    status: z.enum(["completed", "failed"]),
    outputs: z.array(TrialRunOutputSchema),
    error_message: z.string().optional(),
  })
  .strict();

export type TrialRunOutput = z.infer<typeof TrialRunOutputSchema>;
export type TrialRunResult = z.infer<typeof TrialRunResultSchema>;

export function parseTrialRunResult(input: unknown): TrialRunResult {
  const result = TrialRunResultSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("TrialRunResult", result.error, input);
  }
  return result.data;
}

export function safeParseTrialRunResult(input: unknown) {
  return TrialRunResultSchema.safeParse(input);
}
