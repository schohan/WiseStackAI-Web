import { describe, expect, it } from "vitest";
import { inferenceLookupIds } from "../../../model-registry/workflows/catalog/inference-registry.service";
import { ObjectId } from "mongodb";
import {
  familyKeysForStagedModel,
  inferenceAliasesAfterRepoint,
  isDirectOnlyStagedRow,
  isOpenRouterStagedRow,
  matchStagedByFamilyKeys,
  modelFamilyKey,
} from "./source-identity";

describe("modelFamilyKey", () => {
  it("equates an OpenRouter tail with a dated native id", () => {
    expect(modelFamilyKey("claude-sonnet-4.5")).toBe("claude-sonnet-4-5");
    expect(modelFamilyKey("claude-sonnet-4-5-20250929")).toBe("claude-sonnet-4-5");
    expect(modelFamilyKey("anthropic/claude-sonnet-4.5")).toBe("claude-sonnet-4-5");
  });

  it("keeps OpenRouter route suffixes distinct", () => {
    expect(modelFamilyKey("claude-sonnet-4.5:free")).toBe("claude-sonnet-4-5:free");
    expect(modelFamilyKey("anthropic/claude-sonnet-4.5:nitro")).toBe("claude-sonnet-4-5:nitro");
    expect(modelFamilyKey("claude-sonnet-4.5:free")).not.toBe(modelFamilyKey("claude-sonnet-4.5"));
  });

  it("normalizes punctuation without stripping a date that is not a snapshot suffix", () => {
    expect(modelFamilyKey("claude_sonnet_4.5")).toBe("claude-sonnet-4-5");
    expect(modelFamilyKey("claude-20250929-sonnet")).toBe("claude-20250929-sonnet");
  });
});

describe("matchStagedByFamilyKeys", () => {
  const openRouter = {
    identifier: "claude-sonnet-4.5",
    modelSlug: "claude-sonnet-4.5",
    openRouter: { canonicalSlug: "anthropic/claude-sonnet-4.5" },
    primarySource: "openrouter" as const,
  };
  const variant = {
    identifier: "claude-sonnet-4.5:free",
    modelSlug: "claude-sonnet-4.5:free",
    openRouter: { canonicalSlug: "anthropic/claude-sonnet-4.5:free" },
    primarySource: "openrouter" as const,
  };

  it("matches one OpenRouter row and ignores a route variant", () => {
    const match = matchStagedByFamilyKeys(
      [modelFamilyKey("claude-sonnet-4-5-20250929")],
      [openRouter, variant],
    );
    expect(match.kind).toBe("one");
    if (match.kind === "one") expect(match.match).toBe(openRouter);
  });

  it("refuses several rows that share a family key", () => {
    const dotted = { ...openRouter };
    const dashed = {
      identifier: "claude-sonnet-4-5",
      modelSlug: "claude-sonnet-4-5",
      openRouter: { canonicalSlug: "anthropic/claude-sonnet-4-5" },
      primarySource: "openrouter" as const,
    };
    const match = matchStagedByFamilyKeys(
      familyKeysForStagedModel({ identifier: "claude-sonnet-4-5-20250929" }),
      [dotted, dashed],
    );
    expect(match.kind).toBe("several");
  });

  it("returns none when nothing shares the key", () => {
    const match = matchStagedByFamilyKeys([modelFamilyKey("claude-opus-4-7-20260101")], [openRouter]);
    expect(match).toEqual({ kind: "none" });
  });

  it("classifies OpenRouter and direct-only rows", () => {
    expect(isOpenRouterStagedRow({ openRouter: { canonicalSlug: "anthropic/claude" } })).toBe(true);
    expect(isDirectOnlyStagedRow({ primarySource: "direct" })).toBe(true);
    expect(isDirectOnlyStagedRow({ openRouter: null })).toBe(true);
    expect(isDirectOnlyStagedRow({ primarySource: "openrouter", openRouter: {} })).toBe(false);
  });
});

describe("inferenceAliasesAfterRepoint", () => {
  it("keeps the old inference id and drops the new id from the alias list", () => {
    expect(
      inferenceAliasesAfterRepoint(
        ["anthropic/old", "anthropic/claude-sonnet-4.5"],
        "anthropic/claude-sonnet-4-5-20250929",
        "anthropic/claude-sonnet-4.5",
      ),
    ).toEqual(["anthropic/old", "anthropic/claude-sonnet-4-5-20250929"]);
  });
});

describe("inferenceLookupIds", () => {
  it("resolves the canonical id and aliases to the same document", () => {
    expect(
      inferenceLookupIds({
        _id: new ObjectId(),
        id: "anthropic/claude-sonnet-4.5",
        aliases: ["anthropic/claude-sonnet-4-5-20250929"],
      }),
    ).toEqual([
      "anthropic/claude-sonnet-4.5",
      "anthropic/claude-sonnet-4-5-20250929",
    ]);
  });
});
