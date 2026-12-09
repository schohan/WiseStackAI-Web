import { z } from "zod";
import { ContractValidationError } from "./errors";
import { QuickCompareRunOutputSchema } from "./quick-compare-run-result";
import { QuickCompareRunStatusSchema } from "./quick-compare-run-status";

/**
 * Wire format: Execution Plane → Control Plane push for a Quick Compare job,
 * POST /api/internal/quick-compare/{job_id}/status.
 * Mirrors `contracts/quick-compare-status-callback.schema.json` ($id v1): the status,
 * plus the per-model outputs once the job is completed.
 */
export const QuickCompareStatusCallbackSchema = QuickCompareRunStatusSchema.extend({
  /** Echo of the request's metadata.run_id: tells a late callback from an earlier run apart. */
  run_id: z.string().min(1).optional(),
  outputs: z.array(QuickCompareRunOutputSchema).optional(),
}).strict();

export type QuickCompareStatusCallback = z.infer<typeof QuickCompareStatusCallbackSchema>;

export function parseQuickCompareStatusCallback(input: unknown): QuickCompareStatusCallback {
  const result = QuickCompareStatusCallbackSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("QuickCompareStatusCallback", result.error, input);
  }
  return result.data;
}
