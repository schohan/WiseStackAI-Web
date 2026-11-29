import { startMockExecutionPlane, type MockHandle } from "./server";
import { createLogger } from "./logger";
import type { MockConfig } from "./config";

/**
 * Programmatic boot for vitest. Uses an ephemeral port (0), silent logger by
 * default, and a fixed bearer token so the caller can drive the mock without
 * polluting the process env.
 *
 * Usage:
 *   const mock = await startMockForTest({ scenario: "success-fast" });
 *   try { ... } finally { await mock.stop(); }
 */
export interface TestHarnessOptions {
  scenario?: string;
  internalServiceToken?: string;
  silent?: boolean;
  config?: Partial<MockConfig>;
}

export async function startMockForTest(
  options: TestHarnessOptions = {},
): Promise<MockHandle> {
  const logger = options.silent ?? true ? createLogger("silent") : createLogger("debug");
  return startMockExecutionPlane({
    banner: false,
    logger,
    config: {
      port: 0,
      host: "127.0.0.1",
      defaultScenario: options.scenario ?? "success-fast",
      internalServiceToken: options.internalServiceToken ?? "test-token",
      featureOpenRouterQuickCompare: false,
      ...options.config,
    },
  });
}
