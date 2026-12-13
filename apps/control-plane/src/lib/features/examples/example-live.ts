
const DEFAULT_MOCK_SCENARIO = "success-realistic";

/**
 * Live when INFERENCE_MODE is not `mock`, an OpenRouter key is set, and model matching is
 * enabled. Otherwise Generate uses mock answers so the example flow can be tried without
 * calling a model.
 */
export function exampleLiveReady(env: Record<string, string | undefined>): boolean {
  if (env.INFERENCE_MODE?.trim().toLowerCase() === "mock") return false;
  if (!env.OPENROUTER_API_KEY?.trim()) return false;
  const flag = env.FEATURE_OPENROUTER_QUICK_COMPARE;
  return flag === "true" || flag === "1";
}

/** Undefined means the example job should call a live model. */
export function exampleMockScenario(
  env: Record<string, string | undefined>,
): string | undefined {
  if (exampleLiveReady(env)) return undefined;
  return DEFAULT_MOCK_SCENARIO;
}
