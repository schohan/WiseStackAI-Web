import { describe, expect, it } from "vitest";
import { blendedPrice, matchNewModels, newModelMiss, type NewModelCandidate, type NewModelRule } from "./new-model-match";

const since = new Date("2026-12-01T00:00:00Z");
const rule: NewModelRule = {
  since,
  chosenInferenceId: "acme/alpha",
  chosenPrice: 0.01,
  capabilities: ["Text-to-text", "Chat"],
  needsImages: false,
  alreadyReported: new Set(["acme/old-news"]),
};

function candidate(overrides: Partial<NewModelCandidate>): NewModelCandidate {
  return {
    inferenceId: "acme/new",
    displayName: "New",
    providerSlug: "acme",
    createdAt: new Date("2026-12-10T00:00:00Z"),
    status: "active",
    capabilities: ["chat"],
    readsImages: false,
    price: 0.008,
    ...overrides,
  };
}

describe("newModelMiss", () => {
  it("reports an active, newer, capable model that costs no more", () => {
    expect(newModelMiss(candidate({}), rule)).toBeNull();
    expect(newModelMiss(candidate({ price: 0.01 }), rule)).toBeNull();
  });

  it("says why a model isn't reported", () => {
    expect(newModelMiss(candidate({ inferenceId: "acme/alpha" }), rule)).toBe("the chosen model");
    expect(newModelMiss(candidate({ inferenceId: "acme/old-news" }), rule)).toBe("already reported");
    expect(newModelMiss(candidate({ createdAt: since }), rule)).toBe("added before the watch");
    expect(newModelMiss(candidate({ status: "deprecated" }), rule)).toBe("not active");
    expect(newModelMiss(candidate({ capabilities: ["Embedding"] }), rule)).toBe("missing capabilities");
    expect(newModelMiss(candidate({}), { ...rule, needsImages: true })).toBe("can't read images");
    expect(newModelMiss(candidate({ price: 0.02 }), rule)).toBe("pricier");
    expect(newModelMiss(candidate({ price: null }), rule)).toBe("no price");
  });

  it("drops the price rule when the chosen model has no price, and the capability rule with no capabilities", () => {
    expect(newModelMiss(candidate({ price: null }), { ...rule, chosenPrice: null })).toBeNull();
    expect(newModelMiss(candidate({ capabilities: [] }), { ...rule, capabilities: [] })).toBeNull();
  });
});

describe("matchNewModels", () => {
  it("lists matches newest first", () => {
    const older = candidate({ inferenceId: "acme/b", createdAt: new Date("2026-12-05T00:00:00Z") });
    const newer = candidate({ inferenceId: "acme/c", createdAt: new Date("2026-12-09T00:00:00Z") });
    const pricier = candidate({ inferenceId: "acme/d", price: 1 });
    expect(matchNewModels([older, pricier, newer], rule).map((row) => row.inferenceId)).toEqual(["acme/c", "acme/b"]);
  });
});

describe("blendedPrice", () => {
  it("adds input and output, or gives null", () => {
    expect(blendedPrice({ input1kTokens: 0.001, output1kTokens: 0.002 })).toBeCloseTo(0.003);
    expect(blendedPrice({ input1kTokens: 0.001 })).toBeNull();
    expect(blendedPrice(undefined)).toBeNull();
  });
});
