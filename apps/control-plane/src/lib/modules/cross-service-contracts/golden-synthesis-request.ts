import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Control Plane → Execution Plane.
 * Mirrors `contracts/golden-synthesis-request.schema.json` ($id v1).
 */
export const GoldenSynthesisDocumentRefSchema = z
  .object({
    document_id: z.string().min(1),
    original_name: z.string().min(1),
    mime_type: z.string().optional(),
    download_url: z.string().min(1),
  })
  .strict();

export const GoldenSynthesisOptionsSchema = z
  .object({
    max_goldens_per_context: z.number().int().min(1).max(20).optional(),
    include_expected_output: z.boolean().optional(),
    source_files: z.array(z.string()).optional(),
    context_chunks: z.number().int().min(5).max(10).optional(),
    unanswerable_share: z.number().min(0).max(0.5).optional(),
    multi_hop_share: z.number().min(0).max(0.5).optional(),
    field_schema: z
      .array(z.object({ name: z.string().min(1), type: z.enum(["text", "number", "money", "date", "list"]) }).strict())
      .max(50)
      .optional(),
    extraction_prompt: z.string().optional(),
    criteria_description: z.string().min(1).max(2000).optional(),
    task_label: z.string().max(100).optional(),
    case_prompt: z.string().min(1).max(20000).optional(),
    case_context: z.string().max(40000).optional(),
    case_count: z.number().int().min(1).max(5).optional(),
  })
  .strict();

export const SynthesisModelSchema = z
  .object({
    inference_id: z.string().min(1),
    display_name: z.string().optional(),
    provider_slug: z.string().optional(),
    api_base_url: z.string().optional(),
    api_key: z.string().optional(),
    adapter: z.string().optional(),
  })
  .strict();

export const GoldenSynthesisRequestSchema = z
  .object({
    job_id: z.string().min(1),
    organization_id: z.string().min(1),
    mode: z.enum(["from_contexts", "from_documents", "from_images", "draft_criteria", "draft_cases"]),
    provider: z.string().min(1),
    contexts: z.array(z.array(z.string())).optional(),
    documents: z.array(GoldenSynthesisDocumentRefSchema).optional(),
    options: GoldenSynthesisOptionsSchema.optional(),
    model: SynthesisModelSchema.optional(),
  })
  .strict();

export type GoldenSynthesisRequest = z.infer<typeof GoldenSynthesisRequestSchema>;

export function parseGoldenSynthesisRequest(input: unknown): GoldenSynthesisRequest {
  const result = GoldenSynthesisRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("GoldenSynthesisRequest", result.error, input);
  }
  return result.data;
}

export function safeParseGoldenSynthesisRequest(input: unknown) {
  return GoldenSynthesisRequestSchema.safeParse(input);
}
