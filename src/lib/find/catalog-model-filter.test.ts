import { describe, expect, it } from "vitest";
import { catalogCapabilitiesMatchFilters } from "./catalog-model-filter";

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
