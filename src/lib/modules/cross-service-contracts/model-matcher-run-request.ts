import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Control Plane → Execution Plane.
 * Mirrors `contracts/trial-run-request.schema.json` ($id v1).
 */
export const TrialRunModelSchema = z
  .object({
    inference_id: z.string().min(1),
    display_name: z.string().optional(),
    provider_slug: z.string().optional(),
  })
  .strict();

export const TrialRunRequestSchema = z
  .object({
    job_id: z.string().min(1),
    organization_id: z.string().min(1),
    prompt: z.string().min(1),
    context: z.string().optional(),
    models: z.array(TrialRunModelSchema).min(1),
    metadata: z.record(z.unknown()).optional(),
  })
  .strict();

export type TrialRunRequest = z.infer<typeof TrialRunRequestSchema>;

export function parseTrialRunRequest(input: unknown): TrialRunRequest {
  const result = TrialRunRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("TrialRunRequest", result.error, input);
  }
  return result.data;
}

export function safeParseTrialRunRequest(input: unknown) {
  return TrialRunRequestSchema.safeParse(input);
}
