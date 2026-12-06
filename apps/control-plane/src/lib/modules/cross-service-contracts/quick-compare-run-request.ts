import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Control Plane → Execution Plane.
 * Mirrors `contracts/quick-compare-run-request.schema.json` ($id v1).
 */
export const QuickCompareRunModelSchema = z
  .object({
    inference_id: z.string().min(1),
    display_name: z.string().optional(),
    provider_slug: z.string().optional(),
    api_base_url: z.string().optional(),
    api_key: z.string().optional(),
    adapter: z.string().optional(),
    output_modalities: z
      .array(z.enum(["text", "image", "audio", "video"]))
      .min(1)
      .optional(),
    hosting_only: z.array(z.string().min(1)).min(1).optional(),
  })
  .strict();

export const QuickCompareRunRequestSchema = z
  .object({
    job_id: z.string().min(1),
    organization_id: z.string().min(1),
    prompt: z.string().min(1),
    context: z.string().optional(),
    attachments: z
      .array(z.object({ name: z.string().min(1), mime_type: z.string().min(1), url: z.string().min(1) }).strict())
      .max(1)
      .optional(),
    models: z.array(QuickCompareRunModelSchema).min(1),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type QuickCompareRunRequest = z.infer<typeof QuickCompareRunRequestSchema>;

export function parseQuickCompareRunRequest(input: unknown): QuickCompareRunRequest {
  const result = QuickCompareRunRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("QuickCompareRunRequest", result.error, input);
  }
  return result.data;
}

export function safeParseQuickCompareRunRequest(input: unknown) {
  return QuickCompareRunRequestSchema.safeParse(input);
}
