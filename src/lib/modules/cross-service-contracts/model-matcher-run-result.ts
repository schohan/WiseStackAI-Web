import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Execution Plane → Control Plane trial outputs.
 * Mirrors `contracts/model-matcher-run-result.schema.json` ($id v1).
 */
export const ProviderUsageWireSchema = z
  .object({
    prompt_tokens: z.number().int().min(0).optional(),
    completion_tokens: z.number().int().min(0).optional(),
    total_tokens: z.number().int().min(0).optional(),
    cached_tokens: z.number().int().min(0).optional(),
    reasoning_tokens: z.number().int().min(0).optional(),
    cost_usd: z.number().min(0).optional(),
    finish_reason: z.string().optional(),
    native_finish_reason: z.string().optional(),
    generation_id: z.string().optional(),
    model: z.string().optional(),
    provider: z.string().optional(),
  })
  .strict();

export const GeneratedAssetWireSchema = z
  .object({
    kind: z.enum(["image", "audio", "video"]),
    url: z.string().min(1),
    mime_type: z.string().optional(),
    alt: z.string().optional(),
    poster_url: z.string().optional(),
  })
  .strict();

export const ModelMatcherRunOutputSchema = z
  .object({
    inference_id: z.string().min(1),
    text: z.string().optional(),
    assets: z.array(GeneratedAssetWireSchema).optional(),
    latency_ms: z.number().optional(),
    token_count: z.number().int().min(0).optional(),
    usage: ProviderUsageWireSchema.optional(),
    error: z.string().optional(),
  })
  .strict();

export const ModelMatcherRunResultSchema = z
  .object({
    job_id: z.string().min(1),
    status: z.enum(["completed", "failed"]),
    outputs: z.array(ModelMatcherRunOutputSchema),
    error_message: z.string().optional(),
  })
  .strict();

export type ModelMatcherRunOutput = z.infer<typeof ModelMatcherRunOutputSchema>;
export type ModelMatcherRunResult = z.infer<typeof ModelMatcherRunResultSchema>;

export function parseModelMatcherRunResult(input: unknown): ModelMatcherRunResult {
  const result = ModelMatcherRunResultSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("ModelMatcherRunResult", result.error, input);
  }
  return result.data;
}

export function safeParseModelMatcherRunResult(input: unknown) {
  return ModelMatcherRunResultSchema.safeParse(input);
}
