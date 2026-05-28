import type { ModelPricing } from "./model-registry.schema";

export const DEFAULT_MODEL_PRICING: ModelPricing = {
  input1kTokens: 0,
  output1kTokens: 0,
  currency: "USD",
};

/** Normalize pricing from DB/API rows that may omit or partially fill `pricing`. */
export function resolveModelPricing(
  pricing: Partial<ModelPricing> | undefined | null,
): ModelPricing {
  if (!pricing) {
    return { ...DEFAULT_MODEL_PRICING };
  }
  return {
    input1kTokens:
      typeof pricing.input1kTokens === "number" ? pricing.input1kTokens : 0,
    output1kTokens:
      typeof pricing.output1kTokens === "number" ? pricing.output1kTokens : 0,
    currency: pricing.currency ?? "USD",
  };
}
