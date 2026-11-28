import pino from "pino";

/**
 * Pretty-printed logger in dev; raw JSON in CI / production.
 * Honours MOCK_LOG_LEVEL.
 */

const isTTY = process.stdout.isTTY === true;

export function createLogger(level = "info") {
  return pino({
    level,
    transport: isTTY
      ? {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "HH:MM:ss.l",
            ignore: "pid,hostname",
          },
        }
      : undefined,
    base: { svc: "mock-execution-plane" },
  });
}

export type Logger = ReturnType<typeof createLogger>;
