import { hostname } from "node:os";
import pino, { type DestinationStream, type Logger, type LoggerOptions } from "pino";
import { context, trace } from "@opentelemetry/api";
import { asyncLocalStorage } from "../request-context";
import { isProduction } from "../config";
import { readLogConfig, type LogConfig } from "./log-config";
import { RotatingLogFile } from "./rotating-log-file";
import { SplunkLogStream } from "./splunk-log-stream";

// import.meta.env exists under Vite (Astro) only; the worker bundle and tsx scripts use NODE_ENV.
const isProd = import.meta.env?.PROD ?? isProduction;

const REDACT_PATHS = [
  "api_key",
  "apiKey",
  "authorization",
  "password",
  "secret",
  "token",
  "*.api_key",
  "*.apiKey",
  "*.authorization",
  "*.password",
  "*.secret",
  "*.token",
];

/** Which part of the app wrote a line. The scheduler runs `maintenance` as its own process. */
function processName(): string {
  return process.argv[2] === "maintenance" ? "scheduler" : process.env.ROLE?.trim().toLowerCase() || "web";
}

/**
 * What an error line keeps: enough to find the cause. Other properties are left out, since provider
 * and database errors carry request bodies and headers.
 */
export function serializeError(err: unknown, depth = 0): unknown {
  if (!(err instanceof Error)) return err;
  const { code, statusCode } = err as { code?: unknown; statusCode?: unknown };
  return {
    type: err.name,
    message: err.message.slice(0, 2_000),
    ...(typeof code === "string" || typeof code === "number" ? { code } : {}),
    ...(typeof statusCode === "number" ? { statusCode } : {}),
    ...(err.stack ? { stack: err.stack.slice(0, 6_000) } : {}),
    ...(err.cause !== undefined && depth < 3 ? { cause: serializeError(err.cause, depth + 1) } : {}),
  };
}

/** Ids of the request or job this line belongs to, unless the logger or the line already names them. */
function contextFields(bound: Record<string, unknown>): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const store = asyncLocalStorage.getStore();
  if (store) {
    const { requestId, jobId, orgId, userId } = store;
    for (const [key, value] of Object.entries({ requestId, jobId, orgId, userId })) {
      // A key the child logger bound would be written twice.
      if (value && !(key in bound)) fields[key] = value;
    }
  }
  const span = trace.getSpan(context.active())?.spanContext();
  return span ? { ...fields, traceId: span.traceId, spanId: span.spanId } : fields;
}

function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    base: { service: "wisestack", role: processName(), host: hostname(), pid: process.pid },
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    serializers: { err: (err) => serializeError(err) },
    mixin: (_fields, _level, log) => contextFields(log.bindings()),
  };
}

/** Process logger. LOG_SINK chooses stdout, file or splunk; see `alsoFile` for the files kept beside stdout. */
export function createAppLogger(config: LogConfig = readLogConfig(process.env, isProd)): Logger {
  const { level } = config;
  const main = mainStream(config);
  if (!config.alsoFile) return pino(loggerOptions(level), main);
  const streams = [main, new RotatingLogFile(config.file)].map((stream) => ({ level: level as pino.Level, stream }));
  return pino(loggerOptions(level), pino.multistream(streams));
}

function mainStream(config: LogConfig): DestinationStream {
  if (config.sink === "file") return new RotatingLogFile(config.file);
  if (config.sink === "splunk") return new SplunkLogStream(config.splunk);
  if (isProd) return pino.destination(1);
  return pino.transport({
    target: "pino-pretty",
    options: { colorize: true, translateTime: "SYS:standard", ignore: "pid,host,service" },
  });
}

export const logger = createAppLogger();
