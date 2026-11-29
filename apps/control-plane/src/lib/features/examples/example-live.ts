const LIVE_FLAGS = [
  "FEATURE_OPENROUTER_QUICK_COMPARE",
  "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
  "FEATURE_OPENROUTER_TRIALS",
  "EXEC_FEATURE_OPENROUTER_TRIALS",
] as const;

const DEFAULT_MOCK_SCENARIO = "success-realistic";

/**
 * Live when mock mode is off, an OpenRouter key is set, and model matching is enabled.
 * Otherwise Generate uses the mock execution plane so the example flow can be tried
 * without calling a model.
 */
export function exampleLiveReady(env: Record<string, string | undefined>): boolean {
  if (env.MOCK_DEFAULT_SCENARIO?.trim()) return false;
  const key = env.EXEC_OPENROUTER_API_KEY?.trim() || env.OPENROUTER_API_KEY?.trim();
  if (!key) return false;
  const flag = LIVE_FLAGS.map((name) => env[name]).find((value) => value !== undefined);
  return flag === "true" || flag === "1";
}

/** Undefined means the example job should call a live model. */
export function exampleMockScenario(
  env: Record<string, string | undefined>,
): string | undefined {
  const explicit = env.MOCK_DEFAULT_SCENARIO?.trim();
  if (explicit) return explicit;
  if (exampleLiveReady(env)) return undefined;
  return DEFAULT_MOCK_SCENARIO;
}
