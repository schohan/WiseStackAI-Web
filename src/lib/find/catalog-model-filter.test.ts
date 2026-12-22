import { describe, expect, it } from "vitest";
import {
  catalogCapabilitiesMatchFilters,
  catalogModelMatchesRange,
} from "./catalog-model-filter";

describe("catalogCapabilitiesMatchFilters", () => {
  it("returns all models when no filters are selected", () => {
    expect(catalogCapabilitiesMatchFilters(["Chat"], [])).toBe(true);
  });

  it("returns false when model has no capabilities and filters are active", () => {
    expect(catalogCapabilitiesMatchFilters([], ["Chat"])).toBe(false);
  });

  it("matches tier filters via shared registry matcher", () => {
    expect(
      catalogCapabilitiesMatchFilters(["embeddings"], ["Embedding"]),
    ).toBe(true);
    expect(
      catalogCapabilitiesMatchFilters(
        ["function-calling", "chat"],
        ["Function calling / Tools", "Chat"],
      ),
    ).toBe(true);
    expect(
      catalogCapabilitiesMatchFilters(["Text-to-image"], ["Vision"]),
    ).toBe(false);
  });
});

describe("catalogModelMatchesRange", () => {
  const open = { minContextTokens: 0, maxPriceInput: null, maxPriceOutput: null };

  it("includes every model when bounds are open", () => {
    expect(
      catalogModelMatchesRange(
        { contextWindow: 8_000, pricing: { input1kTokens: 0.2, output1kTokens: 0.2 } },
        open,
      ),
    ).toBe(true);
  });

  it("leaves out a model with no fixed price once a price limit is set", () => {
    const router = { contextWindow: 8_000, pricing: { input1kTokens: -1000, output1kTokens: -1000 } };
    expect(catalogModelMatchesRange(router, open)).toBe(true);
    expect(catalogModelMatchesRange(router, { ...open, maxPriceInput: 0.01 })).toBe(false);
  });

  it("excludes models below the minimum context window", () => {
    expect(
      catalogModelMatchesRange(
        { contextWindow: 8_000, pricing: { input1kTokens: 0.001, output1kTokens: 0.001 } },
        { ...open, minContextTokens: 32_000 },
      ),
    ).toBe(false);
    expect(
      catalogModelMatchesRange(
        { contextWindow: 128_000, pricing: { input1kTokens: 0.001, output1kTokens: 0.001 } },
        { ...open, minContextTokens: 32_000 },
      ),
    ).toBe(true);
  });

  it("excludes models above the input or output price cap", () => {
    const model = {
      contextWindow: 128_000,
      pricing: { input1kTokens: 0.01, output1kTokens: 0.03 },
    };
    expect(
      catalogModelMatchesRange(model, { ...open, maxPriceInput: 0.005 }),
    ).toBe(false);
    expect(
      catalogModelMatchesRange(model, { ...open, maxPriceOutput: 0.02 }),
    ).toBe(false);
    expect(
      catalogModelMatchesRange(model, {
        ...open,
        maxPriceInput: 0.01,
        maxPriceOutput: 0.03,
      }),
    ).toBe(true);
  });

  it("treats a missing price as zero so a price cap still includes it", () => {
    expect(
      catalogModelMatchesRange(
        { contextWindow: 4_000 },
        { ...open, maxPriceInput: 0.001, maxPriceOutput: 0.001 },
      ),
    ).toBe(true);
  });
});
