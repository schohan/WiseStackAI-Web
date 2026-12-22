/**
 * Admin choice for backend logs.
 * stdout keeps the process console. file rotates local logs.
 * splunk streams JSON events to an HTTP Event Collector.
 *
 * With stdout, lines are also kept in the rotating files (`alsoFile`) unless an external service
 * collects them, so a request can always be traced on the host itself.
 */

export type LogSink = "stdout" | "file" | "splunk";

export type FileLogConfig = {
  directory: string;
  fileName: string;
  maxBytes: number;
  backupCount: number;
};

export type SplunkLogConfig = {
  url: string;
  token: string;
  index: string;
  source: string;
  sourcetype: string;
};

export type LogConfig = {
  sink: LogSink;
  /** Also write the rotating files. LOG_FILE_FALLBACK=auto: when Grafana (MONITORING=1) or Splunk isn't set up. */
  alsoFile: boolean;
  level: string;
  file: FileLogConfig;
  splunk: SplunkLogConfig;
};

const SINKS = new Set<LogSink>(["stdout", "file", "splunk"]);
const MB = 1024 * 1024;
const GB = 1024 * 1024 * 1024;

/** Accept 10MB, 10mb, 1GB, 1 gb, or a positive byte count. */
export function parseLogMaxBytes(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const text = raw.trim();
  const sized = /^(\d+)\s*(mb|gb)$/i.exec(text);
  if (sized) {
    const amount = Number(sized[1]);
    if (amount < 1) {
      throw new Error(`${name} must be at least 1MB or 1GB`);
    }
    return amount * (sized[2].toLowerCase() === "mb" ? MB : GB);
  }
  if (/^\d+$/.test(text)) {
    const value = Number(text);
    if (value < 1) {
      throw new Error(`${name} must be at least 1 byte`);
    }
    return value;
  }
  throw new Error(`${name} must look like 10MB or 1GB`);
}

function positiveInt(raw: string | undefined, fallback: number, name: string): number {
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} must be a positive integer`);
  }
  return value;
}

function fileName(raw: string | undefined, fallback: string): string {
  const name = (raw ?? "").trim() || fallback;
  if (name.includes("/") || name.includes("\\") || name === "." || name === "..") {
    throw new Error("LOG_FILE_NAME must be a file name, not a path");
  }
  return name;
}

function fileFallback(env: NodeJS.ProcessEnv, sink: LogSink): boolean {
  const raw = (env.LOG_FILE_FALLBACK ?? "").trim().toLowerCase() || "auto";
  if (raw !== "auto" && raw !== "on" && raw !== "off") {
    throw new Error("LOG_FILE_FALLBACK must be auto, on, or off");
  }
  if (sink === "file" || raw === "off") return false;
  if (raw === "on") return true;
  if (env.VITEST === "true" || env.NODE_ENV === "test") return false;
  return sink === "stdout" && (env.MONITORING ?? "").trim() !== "1";
}

export function readLogConfig(
  env: NodeJS.ProcessEnv = process.env,
  isProd = false,
): LogConfig {
  const sinkRaw = (env.LOG_SINK ?? "stdout").trim().toLowerCase();
  if (!SINKS.has(sinkRaw as LogSink)) {
    throw new Error("LOG_SINK must be stdout, file, or splunk");
  }
  const sink = sinkRaw as LogSink;
  const splunk: SplunkLogConfig = {
    url: (env.SPLUNK_HEC_URL ?? "").trim(),
    token: (env.SPLUNK_HEC_TOKEN ?? "").trim(),
    index: (env.SPLUNK_HEC_INDEX ?? "main").trim() || "main",
    source: (env.SPLUNK_HEC_SOURCE ?? "wisestack").trim() || "wisestack",
    sourcetype: (env.SPLUNK_HEC_SOURCETYPE ?? "wisestack:workflow").trim() || "wisestack:workflow",
  };
  if (sink === "splunk") {
    if (!splunk.url.startsWith("https://") && !splunk.url.startsWith("http://")) {
      throw new Error("SPLUNK_HEC_URL must be an http(s) URL when LOG_SINK is splunk");
    }
    if (!splunk.token) {
      throw new Error("SPLUNK_HEC_TOKEN is required when LOG_SINK is splunk");
    }
  }
  return {
    sink,
    alsoFile: fileFallback(env, sink),
    level: (env.LOG_LEVEL ?? "").trim() || (isProd ? "info" : "debug"),
    file: {
      directory: (env.LOG_DIR ?? "./logs").trim() || "./logs",
      fileName: fileName(env.LOG_FILE_NAME, "wisestack.log"),
      maxBytes: parseLogMaxBytes(env.LOG_FILE_MAX_BYTES, 10 * MB, "LOG_FILE_MAX_BYTES"),
      backupCount: positiveInt(env.LOG_FILE_BACKUP_COUNT, 10, "LOG_FILE_BACKUP_COUNT"),
    },
    splunk,
  };
}
