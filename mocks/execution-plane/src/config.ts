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

function envBool(key: string, fallback: boolean): boolean {
  const raw = process.env[key];
  if (raw === undefined) return fallback;
  return raw === "1" || raw.toLowerCase() === "true";
}

export interface MockConfig {
  port: number;
  host: string;
  internalServiceToken: string;
  controlPlaneCallbackUrl: string;
  defaultScenario: string;
  logLevel: string;
  controlEndpointsEnabled: boolean;
}

export function loadConfig(overrides: Partial<MockConfig> = {}): MockConfig {
  return {
    port: overrides.port ?? envInt("MOCK_EXECUTION_PLANE_PORT", 8001),
    host: overrides.host ?? envStr("MOCK_EXECUTION_PLANE_HOST", "0.0.0.0"),
    internalServiceToken:
      overrides.internalServiceToken ??
      envStr("INTERNAL_SERVICE_TOKEN", "dev-token"),
    controlPlaneCallbackUrl:
      overrides.controlPlaneCallbackUrl ??
      envStr("CONTROL_PLANE_CALLBACK_URL", "http://localhost:4321"),
    defaultScenario:
      overrides.defaultScenario ?? envStr("MOCK_DEFAULT_SCENARIO", "success-fast"),
    logLevel: overrides.logLevel ?? envStr("MOCK_LOG_LEVEL", "info"),
    controlEndpointsEnabled:
      overrides.controlEndpointsEnabled ??
      envBool("MOCK_CONTROL_ENDPOINTS", false),
  };
}
