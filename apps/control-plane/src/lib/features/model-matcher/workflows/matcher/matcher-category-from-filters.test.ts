import { describe, expect, it } from "vitest";
import { deriveMatcherCategory } from "./matcher-category-from-filters";

describe("deriveMatcherCategory", () => {
  it("defaults to text generation when no chips are selected", () => {
    expect(deriveMatcherCategory([])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
  });

  it("keeps text-to-text and chat on text generation", () => {
    expect(deriveMatcherCategory(["Chat"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
    expect(deriveMatcherCategory(["Text-to-text", "Chat"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
  });

  it("uses a single more specific live category", () => {
    expect(deriveMatcherCategory(["Reasoning"]).categoryId).toBe("reasoning");
    expect(deriveMatcherCategory(["Code"]).categoryId).toBe("code");
    expect(deriveMatcherCategory(["Structured outputs"]).categoryId).toBe(
      "structured-outputs",
    );
    expect(deriveMatcherCategory(["Function calling / Tools"]).categoryId).toBe(
      "tools",
    );
  });

  it("prefers the most specific live category when several are selected", () => {
    expect(
      deriveMatcherCategory(["Chat", "Code", "Reasoning"]).categoryId,
    ).toBe("code");
    expect(
      deriveMatcherCategory([
        "Function calling / Tools",
        "Code",
        "Reasoning",
        "Chat",
      ]).categoryId,
    ).toBe("tools");
    expect(
      deriveMatcherCategory(["Structured outputs", "Text-to-text"]).categoryId,
    ).toBe("structured-outputs");
  });

  it("allows a live run when a live chip is mixed with a non-live chip", () => {
    expect(deriveMatcherCategory(["Chat", "Text-to-image"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: true,
    });
  });

  it("blocks a live run when only non-live chips are selected", () => {
    expect(deriveMatcherCategory(["Embedding"])).toEqual({
      categoryId: "embedding",
      liveAllowed: false,
    });
    expect(deriveMatcherCategory(["Image editing", "Speech-to-text"])).toEqual({
      categoryId: "speech-to-text",
      liveAllowed: false,
    });
    expect(deriveMatcherCategory(["Text-to-image"])).toEqual({
      categoryId: "text-to-image",
      liveAllowed: true,
    });
    expect(deriveMatcherCategory(["Document", "Text-to-3D"])).toEqual({
      categoryId: "text-generation",
      liveAllowed: false,
    });
  });
});
