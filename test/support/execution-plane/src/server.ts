import { createServer, type Server } from "node:http";
import { loadConfig, type MockConfig } from "./config";
import { JobRegistry } from "./job-registry";
import { createLogger, type Logger } from "./logger";
import { buildContext, dispatch } from "./routes";
import { SynthesisJobRegistry } from "./synthesis-job-registry";
import { TrialJobRegistry } from "./quick-compare-job-registry";

export interface MockHandle {
  url: string;
  port: number;
  config: MockConfig;
  registry: JobRegistry;
  synthesisRegistry: SynthesisJobRegistry;
  trialRegistry: TrialJobRegistry;
  stop(): Promise<void>;
}

export interface StartOptions {
  config?: Partial<MockConfig>;
  logger?: Logger;
  /** When true, server logs a single banner line on listen. Default true. */
  banner?: boolean;
}

/**
 * Start the mock Execution Plane. Resolves once the server is listening.
 * Use `stop()` (or SIGTERM/SIGINT for the CLI variant) to shut down.
 */
export async function startMockExecutionPlane(
  options: StartOptions = {},
): Promise<MockHandle> {
  const config = loadConfig(options.config);
  const logger = options.logger ?? createLogger(config.logLevel);
  const registry = new JobRegistry();
  const synthesisRegistry = new SynthesisJobRegistry();
  const trialRegistry = new TrialJobRegistry();
  const ctx = buildContext(config, registry, synthesisRegistry, trialRegistry, logger);

  const server: Server = createServer((req, res) => {
    void dispatch(req, res, ctx).catch((err) => {
      logger.error({ err: (err as Error).message }, "unhandled request error");
      try {
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(JSON.stringify({ error: "internal_error" }));
      } catch {
        // socket already closed
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(config.port, config.host, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const port =
    typeof address === "object" && address !== null ? address.port : config.port;
  const host = config.host === "0.0.0.0" ? "127.0.0.1" : config.host;
  const url = `http://${host}:${port}`;

  if (options.banner ?? true) {
    logger.info(
      { port, host: config.host, defaultScenario: config.defaultScenario },
      `mock execution plane listening at ${url}`,
    );
  }

  return {
    url,
    port,
    config,
    registry,
    synthesisRegistry,
    trialRegistry,
    stop: async () => {
      registry.abortAll();
      synthesisRegistry.abortAll();
      trialRegistry.abortAll();
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      logger.info("mock execution plane stopped");
    },
  };
}

// CLI entry point: `tsx test/support/execution-plane/src/server.ts`
async function main(): Promise<void> {
  const handle = await startMockExecutionPlane();

  const shutdown = async (signal: string) => {
    handle.config; // touch to keep imports tidy
    process.stderr.write(`\n[mock] received ${signal}, draining...\n`);
    try {
      await handle.stop();
      process.exit(0);
    } catch (err) {
      process.stderr.write(`[mock] shutdown error: ${(err as Error).message}\n`);
      process.exit(1);
    }
  };

  process.on("SIGTERM", () => void shutdown("SIGTERM"));
  process.on("SIGINT", () => void shutdown("SIGINT"));
}

const isDirectRun = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  // Match the file regardless of whether it is invoked via tsx, ts-node,
  // or compiled to dist.
  return entry.endsWith("server.ts") || entry.endsWith("server.js");
})();

if (isDirectRun) {
  main().catch((err) => {
    console.error("[mock] failed to start:", err);
    process.exit(1);
  });
}
