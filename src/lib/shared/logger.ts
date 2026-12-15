import pino, { type Logger, type LoggerOptions } from "pino";
import { context, trace } from "@opentelemetry/api";
import { getRequestId } from "../request-context";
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

function loggerOptions(level: string): LoggerOptions {
  return {
    level,
    base: { service: "control-plane" },
    redact: { paths: REDACT_PATHS, censor: "[redacted]" },
    formatters: {
      log(object) {
        const span = trace.getSpan(context.active());
        const explicit =
          typeof object.requestId === "string" && object.requestId.trim()
            ? object.requestId
            : undefined;
        const requestId = explicit ?? getRequestId();
        const base = requestId ? { ...object, requestId } : { ...object };
        if (!span) return base;
        const spanContext = span.spanContext();
        return {
          ...base,
          traceId: spanContext.traceId,
          spanId: spanContext.spanId,
        };
      },
    },
  };
}

/** Process logger. The sink is chosen by LOG_SINK: stdout, file, or splunk. */
export function createAppLogger(config: LogConfig = readLogConfig(process.env, isProd)): Logger {
  const options = loggerOptions(config.level);
  if (config.sink === "file") {
    return pino(options, new RotatingLogFile(config.file));
  }
  if (config.sink === "splunk") {
    return pino(options, new SplunkLogStream(config.splunk));
  }
  return pino({
    ...options,
    transport: !isProd
      ? {
          target: "pino-pretty",
          options: {
            colorize: true,
            translateTime: "SYS:standard",
          },
        }
      : undefined,
  });
}

export const logger = createAppLogger();
