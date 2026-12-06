import { z } from "zod";
import { ContractValidationError } from "./errors";

/**
 * Wire format: Control Plane → Execution Plane.
 * Mirrors `contracts/eval-run-request.schema.json` ($id v1).
 */
export const EvalRunRequestSchema = z
  .object({
    run_id: z.string().min(1),
    dataset: z.record(z.string(), z.unknown()),
    agent_config: z
      .object({
        organization_id: z.string().min(1),
        model_id: z.string().min(1),
        provider_id: z.string().min(1),
        inference_settings: z.record(z.string(), z.unknown()).optional(),
        inference_id: z.string().min(1).optional(),
        provider_slug: z.string().optional(),
      })
      .passthrough(),
    eval_config: z
      .object({
        matching_mode: z.enum(["ordered", "flexible", "dag"]).optional(),
        timeout_seconds: z.number().int().positive().optional(),
        max_retries: z.number().int().min(0).optional(),
        seed: z.number().int().optional(),
        concurrency: z.number().int().positive().optional(),
        budget: z
          .object({
            max_cost_usd: z.number().positive().optional(),
            max_tokens: z.number().int().positive().optional(),
          })
          .optional(),
        metrics: z.array(z.string()).optional(),
        metadata: z.record(z.string(), z.unknown()).optional(),
        judge: z
          .object({
            model_id: z.string().min(1),
            provider_id: z.string().min(1).optional(),
            inference_id: z.string().optional(),
            provider_slug: z.string().optional(),
            adapter: z.string().optional(),
            hosting_only: z.array(z.string().min(1)).min(1).optional(),
            api_base_url: z.string().optional(),
            api_key: z.string().optional(),
            temperature: z.number().optional(),
            seed: z.number().int().optional(),
            prompt_template_id: z.string().optional(),
          })
          .passthrough()
          .optional(),
      })
      .passthrough()
      .optional(),
  })
  .strict();

export type EvalRunRequest = z.infer<typeof EvalRunRequestSchema>;

export function parseEvalRunRequest(input: unknown): EvalRunRequest {
  const result = EvalRunRequestSchema.safeParse(input);
  if (!result.success) {
    throw new ContractValidationError("EvalRunRequest", result.error, input);
  }
  return result.data;
}

export function safeParseEvalRunRequest(input: unknown) {
  return EvalRunRequestSchema.safeParse(input);
}
