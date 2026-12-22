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

/**
 * True for a price that can be used in a sum or a comparison. OpenRouter lists -1 per token for its
 * routers ("no fixed price": each request bills at the routed model's rate), and the registry keeps
 * that negative number. 0/0 is a known price: the model is free.
 */
export function hasKnownPrice(
  pricing: unknown,
): pricing is { input1kTokens: number; output1kTokens: number } {
  const row = pricing as { input1kTokens?: unknown; output1kTokens?: unknown } | null | undefined;
  return isKnownAmount(row?.input1kTokens) && isKnownAmount(row?.output1kTokens);
}

/** Input plus output price per 1K tokens, or null when the model has no known price. */
export function blendedPrice(pricing: unknown): number | null {
  return hasKnownPrice(pricing) ? pricing.input1kTokens + pricing.output1kTokens : null;
}

/** Total of several costs, or null when any of them is unknown (null, or negative on old rows). */
export function sumCosts(costs: Iterable<number | null | undefined>): number | null {
  let total = 0;
  for (const cost of costs) {
    if (!isKnownAmount(cost)) return null;
    total += cost;
  }
  return total;
}

function isKnownAmount(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}
