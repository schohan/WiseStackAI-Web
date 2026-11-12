import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Control Plane → Execution Plane.
 * Mirrors `contracts/model-matcher-run-request.schema.json` ($id v1).
 */
export const ModelMatcherRunModelSchema = z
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
  })
  .strict();

export const ModelMatcherRunRequestSchema = z
  .object({
    job_id: z.string().min(1),
    organization_id: z.string().min(1),
    prompt: z.string().min(1),
    context: z.string().optional(),
    models: z.array(ModelMatcherRunModelSchema).min(1),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export type ModelMatcherRunRequest = z.infer<typeof ModelMatcherRunRequestSchema>;

export function parseModelMatcherRunRequest(input: unknown): ModelMatcherRunRequest {
  const result = ModelMatcherRunRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("ModelMatcherRunRequest", result.error, input);
  }
  return result.data;
}

export function safeParseModelMatcherRunRequest(input: unknown) {
  return ModelMatcherRunRequestSchema.safeParse(input);
}
