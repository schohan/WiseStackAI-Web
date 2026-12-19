import { describe, expect, it } from "vitest";
import { deriveQuickCompareCategory } from "./quick-compare-category-from-filters";

describe("deriveQuickCompareCategory", () => {
  it("defaults to text generation when no chips are selected", () => {
    expect(deriveQuickCompareCategory([])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
  });

  it("uses the scenario's category until a chip is selected", () => {
    expect(deriveQuickCompareCategory([], "text-to-image")).toEqual({ categoryId: "text-to-image", liveAllowed: true });
    expect(deriveQuickCompareCategory(["Code"], "text-to-image").categoryId).toBe("code");
  });

  it("keeps text-to-text and chat on text generation", () => {
    expect(deriveQuickCompareCategory(["Chat"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
    expect(deriveQuickCompareCategory(["Text-to-text", "Chat"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
  });

  it("uses a single more specific live category", () => {
    expect(deriveQuickCompareCategory(["Reasoning"]).categoryId).toBe("reasoning");
    expect(deriveQuickCompareCategory(["Code"]).categoryId).toBe("code");
    expect(deriveQuickCompareCategory(["Structured outputs"]).categoryId).toBe(
      "structured-outputs",
    );
    expect(deriveQuickCompareCategory(["Function calling / Tools"]).categoryId).toBe(
      "tools",
    );
  });

  it("prefers the most specific live category when several are selected", () => {
    expect(
      deriveQuickCompareCategory(["Chat", "Code", "Reasoning"]).categoryId,
    ).toBe("code");
    expect(
      deriveQuickCompareCategory([
        "Function calling / Tools",
        "Code",
        "Reasoning",
        "Chat",
      ]).categoryId,
    ).toBe("tools");
    expect(
      deriveQuickCompareCategory(["Structured outputs", "Text-to-text"]).categoryId,
    ).toBe("structured-outputs");
  });

  it("allows a live run when a live chip is mixed with a non-live chip", () => {
    expect(deriveQuickCompareCategory(["Chat", "Text-to-image"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
  });

  it("blocks a live run when only non-live chips are selected", () => {
    expect(deriveQuickCompareCategory(["Embedding"])).toEqual({
      categoryId: "embedding",
      liveAllowed: false,
    });
    expect(deriveQuickCompareCategory(["Image editing", "Speech-to-text"])).toEqual({
      categoryId: "speech-to-text",
      liveAllowed: false,
    });
    expect(deriveQuickCompareCategory(["Text-to-image"])).toEqual({
      categoryId: "text-to-image",
      liveAllowed: true,
    });
    expect(deriveQuickCompareCategory(["Document", "Text-to-3D"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: false,
    });
  });
});
