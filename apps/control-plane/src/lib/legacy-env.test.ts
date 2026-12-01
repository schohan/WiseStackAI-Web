import { describe, expect, it } from "vitest";
import { assertNoLegacyEnv, LegacyEnvError, legacyEnvProblems } from "./legacy-env";

describe("legacy environment variables", () => {
  it("names the replacement for each renamed variable that is set", () => {
    expect(
      legacyEnvProblems({
        EVALUATION_BACKEND_URL: "http://plane",
        EXEC_EVALUATION_TIMEOUT: "30",
        FEATURE_OPENROUTER_MODEL_MATCHER: "true",
        BENCHMARK_BACKEND_URL: "http://plane",
        UNSET_ONE: undefined,
      }),
    ).toEqual([
      "EVALUATION_BACKEND_URL is now BENCHMARK_BACKEND_URL",
      "EXEC_EVALUATION_TIMEOUT is now EXEC_BENCHMARK_TIMEOUT",
      "FEATURE_OPENROUTER_MODEL_MATCHER is now FEATURE_OPENROUTER_QUICK_COMPARE",
    ]);
  });

  it("passes a clean environment and refuses one with old names", () => {
    expect(() => assertNoLegacyEnv({ BENCHMARK_BACKEND_URL: "x", FEATURE_OPENROUTER_QUICK_COMPARE: "true" })).not.toThrow();
    expect(() => assertNoLegacyEnv({ EXEC_FEATURE_OPENROUTER_TRIALS: "1" })).toThrow(LegacyEnvError);
    expect(() => assertNoLegacyEnv({ EXEC_FEATURE_OPENROUTER_TRIALS: "1" })).toThrow(/EXEC_FEATURE_OPENROUTER_QUICK_COMPARE/);
  });
});
