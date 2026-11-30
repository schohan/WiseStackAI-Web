import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Control Plane.
 * Mirrors `contracts/golden-synthesis-result.schema.json` ($id v1).
 */
export const GoldenDraftSampleSchema = z
  .object({
    input: z.string(),
    expected_output: z.string(),
    context: z.array(z.string()).nullish().transform((value) => value ?? undefined),
    source_file: z.string().nullish().transform((value) => value ?? undefined),
    evaluation_criteria: z.array(z.string()).optional(),
    question_type: z.enum(["lookup", "multi_hop", "numeric", "conflict", "unanswerable"]).optional(),
    answerable: z.boolean().optional(),
    answer_chunks: z.array(z.number().int().min(0)).optional(),
    document_id: z.string().optional(),
    extracted_fields: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const GoldenSynthesisResultSchema = z
  .object({
    job_id: z.string().min(1),
    status: z.enum(["ready_for_review", "failed"]),
    draft_samples: z.array(GoldenDraftSampleSchema),
    error_message: z.string().optional(),
    credits_used: z.number().int().min(0).optional(),
  })
  .strict();

export type GoldenDraftSample = z.infer<typeof GoldenDraftSampleSchema>;
export type GoldenSynthesisResult = z.infer<typeof GoldenSynthesisResultSchema>;

export function parseGoldenSynthesisResult(input: unknown): GoldenSynthesisResult {
  const result = GoldenSynthesisResultSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("GoldenSynthesisResult", result.error, input);
  }
  return result.data;
}

export function safeParseGoldenSynthesisResult(input: unknown) {
  return GoldenSynthesisResultSchema.safeParse(input);
}
