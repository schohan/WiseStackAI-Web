import { describe, expect, it } from "vitest";
import {
  parseBulkPromoteFiltersFromBody,
  parseStagedModelFiltersFromSearchParams,
  resolveStagedProviderSlug,
  stagedRowMatchesProvider,
  summarizeStagedProviders,
} from "./registry-staged-filters";

describe("staged provider filters", () => {
  const providersById = new Map([
    ["507f1f77bcf86cd799439011", { slug: "openai" }],
  ]);

  it("resolves a provider id to its slug and leaves slugs unchanged", () => {
    expect(resolveStagedProviderSlug("openai", providersById)).toBe("openai");
    expect(
      resolveStagedProviderSlug("507f1f77bcf86cd799439011", providersById),
    ).toBe("openai");
    expect(resolveStagedProviderSlug("  ", providersById)).toBe("");
  });

  it("matches rows only when a provider is selected", () => {
    const row = { providerSlug: "anthropic", providerName: "Anthropic" };
    expect(stagedRowMatchesProvider(row, "")).toBe(true);
    expect(stagedRowMatchesProvider(row, "anthropic")).toBe(true);
    expect(stagedRowMatchesProvider(row, "openai")).toBe(false);
  });

  it("counts providers from the capability-scoped rows and keeps a zero-count selection", () => {
    const options = summarizeStagedProviders(
      [
        { providerSlug: "openai", providerName: "OpenAI" },
        { providerSlug: "openai", providerName: "OpenAI" },
        { providerSlug: "anthropic", providerName: "Anthropic" },
      ],
      { slug: "google", name: "Google" },
    );
    expect(options).toEqual([
      { slug: "anthropic", name: "Anthropic", count: 1 },
      { slug: "google", name: "Google", count: 0 },
      { slug: "openai", name: "OpenAI", count: 2 },
    ]);
  });

  it("reads provider from the staged list query and bulk promote body", () => {
    const url = new URL("http://localhost/api/admin/registry/staged-models?provider=openai");
    expect(parseStagedModelFiltersFromSearchParams(url).provider).toBe("openai");
    expect(parseBulkPromoteFiltersFromBody({ provider: " openai " }).provider).toBe("openai");
    expect(parseBulkPromoteFiltersFromBody({}).provider).toBeUndefined();
  });
});
