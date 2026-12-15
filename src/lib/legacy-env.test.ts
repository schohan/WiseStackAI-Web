import { describe, expect, it } from "vitest";
import { assertNoLegacyEnv, LegacyEnvError, legacyEnvProblems } from "./legacy-env";

describe("legacy environment variables", () => {
  it("names the replacement for each renamed variable that is set", () => {
    expect(
      legacyEnvProblems({
        FEATURE_OPENROUTER_TRIALS: "true",
        FEATURE_OPENROUTER_MODEL_MATCHER: "true",
        FEATURE_OPENROUTER_QUICK_COMPARE: "true",
        UNSET_ONE: undefined,
      }),
    ).toEqual([
      "FEATURE_OPENROUTER_MODEL_MATCHER is now FEATURE_OPENROUTER_QUICK_COMPARE",
      "FEATURE_OPENROUTER_TRIALS is now FEATURE_OPENROUTER_QUICK_COMPARE",
    ]);
  });

  it("passes a clean environment and refuses one with old names", () => {
    expect(() => assertNoLegacyEnv({ FEATURE_OPENROUTER_QUICK_COMPARE: "true" })).not.toThrow();
    expect(() => assertNoLegacyEnv({ FEATURE_OPENROUTER_TRIALS: "1" })).toThrow(LegacyEnvError);
    expect(() => assertNoLegacyEnv({ FEATURE_OPENROUTER_TRIALS: "1" })).toThrow(/FEATURE_OPENROUTER_QUICK_COMPARE/);
  });
});
