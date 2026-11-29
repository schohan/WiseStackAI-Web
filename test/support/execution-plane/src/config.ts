/**
 * Mock Execution Plane configuration. Read from process.env at startup.
 * No defaults are read from .env files here — the user (or `npm run mock:*`
 * via the root) is responsible for supplying values.
 */

import {
  DEFAULT_OPENROUTER_APP_TITLE,
  DEFAULT_OPENROUTER_CHAT_URL,
  DEFAULT_OPENROUTER_HTTP_REFERER,
  DEFAULT_OPENROUTER_TIMEOUT_MS,
} from "./openrouter-chat";

function envStr(key: string, fallback: string): string {
  return process.env[key] ?? fallback;
}

function envInt(key: string, fallback: number): number {
  const raw = process.env[key];
  if (raw === undefined) return fallback;
  const n = Number.parseInt(raw, 10);
  if (Number.isNaN(n)) {
    throw new Error(`[mock-execution-plane] env ${key}=${raw} is not an integer`);
  }
  return n;
}

function envBool(key: string): boolean {
  const raw = process.env[key];
  return raw === "true" || raw === "1";
}

function envOpenRouterQuickCompareFlag(): boolean {
  const keys = [
    "FEATURE_OPENROUTER_QUICK_COMPARE",
    "FEATURE_OPENROUTER_TRIALS",
    "EXEC_FEATURE_OPENROUTER_TRIALS",
    "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
  ] as const;
  for (const key of keys) {
    if (process.env[key] !== undefined) {
      return envBool(key);
    }
  }
  return false;
}

export interface MockConfig {
  port: number;
  host: string;
  internalServiceToken: string;
  defaultScenario: string;
  logLevel: string;
  featureOpenRouterQuickCompare: boolean;
  openRouterApiKey?: string;
  openRouterChatUrl: string;
  openRouterHttpReferer: string;
  openRouterAppTitle: string;
  openRouterTimeoutMs: number;
  /** Test-only fetch override for live OpenRouter calls. */
  openRouterFetch?: typeof fetch;
}

export function isOpenRouterQuickCompareEnabled(config: MockConfig): boolean {
  return config.featureOpenRouterQuickCompare && Boolean(config.openRouterApiKey);
}

/** Live chat when the feature flag is on and a key is available from env or the request. */
export function shouldRunLiveQuickCompare(
  config: MockConfig,
  payload: { models: Array<{ api_key?: string }> },
): boolean {
  if (!config.featureOpenRouterQuickCompare) return false;
  if (config.openRouterApiKey) return true;
  return payload.models.some((model) => Boolean(model.api_key));
}

export function loadConfig(overrides: Partial<MockConfig> = {}): MockConfig {
  const apiKey =
    overrides.openRouterApiKey ?? process.env.OPENROUTER_API_KEY ?? undefined;
  return {
    port: overrides.port ?? envInt("MOCK_EXECUTION_PLANE_PORT", 8001),
    host: overrides.host ?? envStr("MOCK_EXECUTION_PLANE_HOST", "0.0.0.0"),
    internalServiceToken:
      overrides.internalServiceToken ??
      envStr("INTERNAL_SERVICE_TOKEN", "dev-token"),
    defaultScenario:
      overrides.defaultScenario ?? envStr("MOCK_DEFAULT_SCENARIO", "success-realistic"),
    logLevel: overrides.logLevel ?? envStr("MOCK_LOG_LEVEL", "info"),
    featureOpenRouterQuickCompare:
      overrides.featureOpenRouterQuickCompare ?? envOpenRouterQuickCompareFlag(),
    openRouterApiKey: apiKey && apiKey.length > 0 ? apiKey : undefined,
    openRouterChatUrl:
      overrides.openRouterChatUrl ??
      envStr("OPENROUTER_CHAT_URL", DEFAULT_OPENROUTER_CHAT_URL),
    openRouterHttpReferer:
      overrides.openRouterHttpReferer ??
      envStr("OPENROUTER_HTTP_REFERER", DEFAULT_OPENROUTER_HTTP_REFERER),
    openRouterAppTitle:
      overrides.openRouterAppTitle ??
      envStr("OPENROUTER_APP_TITLE", DEFAULT_OPENROUTER_APP_TITLE),
    openRouterTimeoutMs:
      overrides.openRouterTimeoutMs ??
      envInt("OPENROUTER_TIMEOUT_MS", DEFAULT_OPENROUTER_TIMEOUT_MS),
    openRouterFetch: overrides.openRouterFetch,
  };
}
