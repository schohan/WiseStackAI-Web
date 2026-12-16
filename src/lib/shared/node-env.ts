/**
 * NODE_ENV / MODE / ENVIRONMENT values, with short forms accepted:
 *   "dev" = "development", "prod" = "production", "stage" = "staging", "test" = "test".
 * Case and surrounding spaces are ignored. Anything else (including unset) is "other".
 */
export type NodeEnvName = "development" | "production" | "staging" | "test" | "other";

const ALIASES: Record<string, NodeEnvName> = {
  dev: "development",
  development: "development",
  prod: "production",
  production: "production",
  stage: "staging",
  staging: "staging",
  test: "test",
};

export function normalizeNodeEnv(raw: string | undefined | null): NodeEnvName {
  return ALIASES[(raw ?? "").trim().toLowerCase()] ?? "other";
}

export const isProductionEnv = (raw: string | undefined | null): boolean => normalizeNodeEnv(raw) === "production";
export const isDevelopmentEnv = (raw: string | undefined | null): boolean => normalizeNodeEnv(raw) === "development";
export const isStagingEnv = (raw: string | undefined | null): boolean => normalizeNodeEnv(raw) === "staging";
export const isTestEnv = (raw: string | undefined | null): boolean => normalizeNodeEnv(raw) === "test";

/**
 * Whether LLM_OVERRIDE_URL (one local model server for every call) may be used: always outside a
 * production build (pnpm dev), and in a built image only when ENVIRONMENT is dev or test. Staging,
 * production and a container that names no environment call real providers.
 */
export function llmOverrideAllowed(nodeEnv: string | undefined | null, environment: string | undefined | null): boolean {
  if (!isProductionEnv(nodeEnv)) return true;
  return isDevelopmentEnv(environment) || isTestEnv(environment);
}

/** Deployed environments that need Atlas / seed guards (staging and production). */
export const isDeployEnv = (raw: string | undefined | null): boolean => {
  const name = normalizeNodeEnv(raw);
  return name === "staging" || name === "production";
};
