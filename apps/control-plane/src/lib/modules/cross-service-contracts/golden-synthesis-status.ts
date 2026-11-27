import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane status for synthesis jobs.
 * Mirrors `contracts/golden-synthesis-status.schema.json` ($id v1).
 */
export const SynthesisStatusSchema = z.enum([
  "queued",
  "parsing",
  "generating",
  "ready_for_review",
  "failed",
  "cancelled",
]);
export type SynthesisStatus = z.infer<typeof SynthesisStatusSchema>;

export const GoldenSynthesisStatusSchema = z
  .object({
    job_id: z.string().min(1),
    status: SynthesisStatusSchema,
    progress: z.number().min(0).max(1).optional(),
    message: z.string().nullish().transform((value) => value ?? undefined),
    started_at: z.string().optional(),
    completed_at: z.string().nullish().transform((value) => value ?? undefined),
    error_message: z.string().nullish().transform((value) => value ?? undefined),
  })
  .strict();

export type GoldenSynthesisStatus = z.infer<typeof GoldenSynthesisStatusSchema>;

export function parseGoldenSynthesisStatus(input: unknown): GoldenSynthesisStatus {
  const result = GoldenSynthesisStatusSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("GoldenSynthesisStatus", result.error, input);
  }
  return result.data;
}

export function safeParseGoldenSynthesisStatus(input: unknown) {
  return GoldenSynthesisStatusSchema.safeParse(input);
}
