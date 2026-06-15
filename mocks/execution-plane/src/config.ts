/**
 * Mock Execution Plane configuration. Read from process.env at startup.
 * No defaults are read from .env files here — the user (or `npm run mock:*`
 * via the root) is responsible for supplying values.
 */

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

export interface MockConfig {
  port: number;
  host: string;
  internalServiceToken: string;
  defaultScenario: string;
  logLevel: string;
}

export function loadConfig(overrides: Partial<MockConfig> = {}): MockConfig {
  return {
    port: overrides.port ?? envInt("MOCK_EXECUTION_PLANE_PORT", 8001),
    host: overrides.host ?? envStr("MOCK_EXECUTION_PLANE_HOST", "0.0.0.0"),
    internalServiceToken:
      overrides.internalServiceToken ??
      envStr("INTERNAL_SERVICE_TOKEN", "dev-token"),
    defaultScenario:
      overrides.defaultScenario ?? envStr("MOCK_DEFAULT_SCENARIO", "success-realistic"),
    logLevel: overrides.logLevel ?? envStr("MOCK_LOG_LEVEL", "info"),
  };
}
