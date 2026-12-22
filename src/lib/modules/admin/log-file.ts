import fs, { createReadStream } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline";
import { readLogConfig } from "../../shared/log-config";

/**
 * Reads rotated JSON log files for the superadmin viewer.
 * Only regular files inside the configured log directory are opened.
 * Symlinks are skipped so a planted link cannot pull in another path.
 */

export type LogSource = {
  directory: string;
  fileName: string;
};

export type LogEntry = {
  /** When what it reports began, in milliseconds (`lineStart`). */
  time: number | null;
  level: string;
  /** Process that wrote it: web, worker or scheduler. */
  role: string | null;
  message: string;
  requestId: string | null;
  jobId: string | null;
  orgId: string | null;
  userId: string | null;
  fields: Record<string, unknown>;
};

/**
 * The lines of one request or job in the order things began, unparsed: its own, those of the jobs it queued, and,
 * for a job, those of the request that queued it. Empty when the id is neither.
 */
export async function requestLines(read: LogRead, id: string): Promise<string[]> {
  const requestIds = new Set<string>();
  const jobIds = new Set<string>();
  await readLogLines(read, (raw) => {
    if (!raw.includes(id)) return;
    const line = parseLogObject(raw);
    if (!line) return;
    const { requestId, jobId } = lineIds(line);
    const queueJob = queueJobIdOf(line);
    if (requestId === id) {
      requestIds.add(id);
      if (queueJob) jobIds.add(queueJob);
    } else if (jobId === id && (queueJob || !requestId)) {
      jobIds.add(id);
      if (requestId) requestIds.add(requestId);
    }
  });
  if (requestIds.size === 0 && jobIds.size === 0) return [];

  const wanted = [...requestIds, ...jobIds];
  const found: ({ raw: string } & CallTime)[] = [];
  await readLogLines(read, (raw) => {
    if (!wanted.some((one) => raw.includes(one))) return;
    const line = parseLogObject(raw);
    if (!line) return;
    const ids = lineIds(line);
    // A line that names a request belongs to that one, even when it mentions the same job.
    const belongs = ids.requestId ? requestIds.has(ids.requestId) : ids.jobId !== null && jobIds.has(ids.jobId);
    if (belongs) found.push({ raw, ...callTime(line) });
  });
  return found.sort(byCallOrder).map(({ raw }) => raw);
}

/** Where pino puts the time, found without parsing the line. */
const LINE_TIME = /"time":(\d{12,})/;
const MAX_STRING = 4_000;
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,127}$/;

const SECRET_NAMES = new Set([
  "api_key",
  "apikey",
  "authorization",
  "password",
  "secret",
  "token",
  "credential",
  "credentials",
  "hec_token",
]);

const SECRET_SUFFIXES = [
  "_api_key",
  "_token",
  "_secret",
  "_password",
  "_credential",
  "_credentials",
];

const PINO_LEVELS: Record<number, string> = {
  10: "trace",
  20: "debug",
  30: "info",
  40: "warn",
  50: "error",
  60: "fatal",
};

type FileRef = {
  path: string;
  index: number;
};

/** The log file every process writes: web, worker and scheduler share one file in one directory. */
export function logSourceFromEnv(env: NodeJS.ProcessEnv = process.env): LogSource {
  const { file } = readLogConfig(env, false);
  return { directory: file.directory, fileName: file.fileName };
}

/** Every kept log file, oldest lines first, for reading a request from its start. */
export function logFilesOldestFirst(env: NodeJS.ProcessEnv = process.env): { directory: string; files: string[] } {
  const source = logSourceFromEnv(env);
  const files = filesForSource(source).sort((a, b) => b.index - a.index);
  return { directory: path.resolve(source.directory), files: files.map((file) => file.path) };
}

/** Why the logs page has no lines to list, or null when there are files. */
export function logDirectoryNotice(files: string[], env: NodeJS.ProcessEnv = process.env): string | null {
  if (files.length > 0) return null;
  const { sink, alsoFile, file } = readLogConfig(env, false);
  if (sink !== "file" && !alsoFile) {
    return "Log files are off, because Grafana or Splunk collects the logs here (or LOG_FILE_FALLBACK=off). Read them there, or set LOG_FILE_FALLBACK=on for web, worker and scheduler to keep files as well.";
  }
  if (!fs.existsSync(path.resolve(file.directory))) {
    return "The log directory is not there yet. It is created when a process writes its first file line.";
  }
  return "No log lines in the shared log directory yet.";
}

export type LogRead = {
  files: string[];
  /** Skip lines written before this (ms). */
  from?: number;
  /** Read only the newest part of the files, this many bytes. */
  maxBytes?: number;
};

/**
 * Passes every kept line to `visit`, oldest first, reading line by line so file size doesn't matter.
 * Lines before `from` are skipped without being parsed. Says whether `maxBytes` left lines unread.
 */
export async function readLogLines(
  { files, from = 0, maxBytes = Number.POSITIVE_INFINITY }: LogRead,
  visit: (raw: string) => void,
): Promise<{ truncated: boolean }> {
  const parts: { file: string; start: number }[] = [];
  let remaining = maxBytes;
  let truncated = false;
  for (const file of [...files].reverse()) {
    const stat = fs.statSync(file, { throwIfNoEntry: false });
    // Nothing in a file is newer than its last write.
    if (!stat || stat.mtimeMs < from) continue;
    if (remaining <= 0) {
      truncated = true;
      break;
    }
    const start = Math.max(0, stat.size - remaining);
    if (start > 0) truncated = true;
    remaining -= stat.size - start;
    parts.unshift({ file, start });
  }
  for (const { file, start } of parts) {
    let partial = start > 0;
    try {
      for await (const raw of createInterface({ input: createReadStream(file, { start }), crlfDelay: Infinity })) {
        if (partial) {
          partial = false;
          continue;
        }
        const time = from > 0 ? LINE_TIME.exec(raw)?.[1] : undefined;
        if (time && Number(time) < from) continue;
        if (raw.trim()) visit(raw);
      }
    } catch (err) {
      // Rotated away while we were reading.
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
  return { truncated };
}

function filesForSource(source: LogSource): FileRef[] {
  if (!SAFE_NAME.test(source.fileName) || source.fileName.includes("..")) return [];
  const root = path.resolve(source.directory);
  if (!fs.existsSync(root)) return [];
  let realRoot: string;
  try {
    if (!fs.statSync(root).isDirectory()) return [];
    realRoot = fs.realpathSync(root);
  } catch {
    return [];
  }
  let names: string[];
  try {
    names = fs.readdirSync(realRoot);
  } catch {
    return [];
  }
  const refs: FileRef[] = [];
  for (const item of rotatedIndexes(source.fileName, names)) {
    const full = path.join(realRoot, item.name);
    try {
      const stat = fs.lstatSync(full);
      if (!stat.isFile()) continue;
      const real = fs.realpathSync(full);
      const relative = path.relative(realRoot, real);
      if (relative.startsWith("..") || path.isAbsolute(relative)) continue;
      refs.push({
        path: full,
        index: item.index,
      });
    } catch {
      continue;
    }
  }
  return refs;
}

function rotatedIndexes(fileName: string, names: string[]): { name: string; index: number }[] {
  const escaped = fileName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(`^${escaped}(?:\\.(\\d+))?$`);
  const found: { name: string; index: number }[] = [];
  for (const name of names) {
    const match = pattern.exec(name);
    if (!match) continue;
    const index = match[1] === undefined ? 0 : Number(match[1]);
    if (!Number.isInteger(index)) continue;
    found.push({ name, index });
  }
  return found;
}

/** A log line as an object, or null when it isn't one (a stack trace someone printed, half a line). */
export function parseLogObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Who and what a line is about, wherever the process that wrote it put the ids. */
export function lineIds(line: Record<string, unknown>) {
  return {
    requestId: requestIdOf(line),
    jobId: textFieldNested(line, ["jobId", "job_id"]),
    orgId: textFieldNested(line, ["orgId", "org_id", "organizationId", "organization_id"]),
    userId: textFieldNested(line, ["userId", "user_id", "actorId", "actor_id"]),
  };
}

/**
 * The queue job whose own step this line is, or null. The queue and the worker name the job's type on
 * those. A bare `jobId` may be a mention from another request (a cancel), or, before 2026-12-22, a
 * comparison's or dataset's own id, which every run shares.
 */
export function queueJobIdOf(line: Record<string, unknown>): string | null {
  return typeof line.jobType === "string" ? lineIds(line).jobId : null;
}

/**
 * Lines that report a whole call and are written when it ends, after the lines of what it set off.
 * Not "job completed" and the like: those report the end, and "job started" has a line of its own.
 */
const WHOLE_CALLS = new Set([
  "request", "outgoing call", "slow database command", "database command failed", "webhook delivered",
  "maintenance done", "maintenance failed",
]);

/** When what the line reports began, in milliseconds. */
export function lineStart(line: Record<string, unknown>): number | null {
  const time = lineTime(line);
  const whole = typeof line.msg === "string" && WHOLE_CALLS.has(line.msg);
  return time !== null && whole && typeof line.durationMs === "number" ? time - line.durationMs : time;
}

type CallTime = { start: number; end: number };

export function callTime(line: Record<string, unknown>): CallTime {
  return { start: lineStart(line) ?? 0, end: lineTime(line) ?? 0 };
}

/** The order things began. Of two that began together, the longer set off the other; else as written. */
export function byCallOrder(a: CallTime, b: CallTime): number {
  return a.start - b.start || b.end - a.end;
}

/** What a warning or error line says went wrong, or null. */
export function lineProblem(line: Record<string, unknown>): string | null {
  const err = line.err;
  const fromError = err && typeof err === "object" ? textField(err as Record<string, unknown>, ["message"]) : textField(line, ["err"]);
  const said = fromError ?? textField(line, ["error", "errorMessage", "error_message", "detail", "reason", "code"]);
  const msg = textField(line, ["msg"]);
  // The closing line of a request: its status says it already.
  const text = said ?? (msg === "request" ? null : msg);
  return text ? scrubText(text.split("\n")[0]!).slice(0, 300) : null;
}

/** One line as the logs page shows it, with secrets removed. */
export function toLogEntry(raw: string): LogEntry {
  const parsed = parseLogObject(raw);
  if (!parsed) {
    const line = scrubText(raw.trim()).slice(0, MAX_STRING);
    return { time: null, level: "raw", role: null, message: line, requestId: null, jobId: null, orgId: null, userId: null, fields: { line } };
  }
  const line = redact(parsed) as Record<string, unknown>;
  return {
    ...lineIds(line),
    time: lineStart(line),
    level: normalizeLevel(line.level),
    role: textField(line, ["role", "service"]),
    message: textField(line, ["msg", "event", "message", "action", "step"]) ?? "log",
    fields: line,
  };
}

/** When a line was written, in milliseconds. */
export function lineTime(line: Record<string, unknown>): number | null {
  const value = line.time ?? line.timestamp ?? line.ts;
  if (typeof value === "number" && Number.isFinite(value)) return value < 1e12 ? value * 1000 : value;
  const parsed = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isNaN(parsed) ? null : parsed;
}

export function normalizeLevel(value: unknown): string {
  if (typeof value === "number" && Number.isFinite(value)) {
    return PINO_LEVELS[value] ?? String(value);
  }
  if (typeof value === "string") {
    const text = value.trim().toLowerCase();
    if (/^\d+$/.test(text)) return PINO_LEVELS[Number(text)] ?? text;
    if (text === "warning") return "warn";
    if (text === "critical") return "fatal";
    return text || "info";
  }
  return "info";
}

function requestIdOf(obj: Record<string, unknown>): string | null {
  const direct = textField(obj, ["requestId", "request_id"]);
  if (direct) return direct;
  const params = obj.params;
  if (params && typeof params === "object" && !Array.isArray(params)) {
    const nested = textField(params as Record<string, unknown>, ["requestId", "request_id"]);
    if (nested) return nested;
  }
  return textField(obj, ["traceId", "trace_id"]);
}

function textField(obj: Record<string, unknown>, keys: string[]): string | null {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return null;
}

/** Route logs put the tenant on `params`, not the top-level event. */
function textFieldNested(obj: Record<string, unknown>, keys: string[]): string | null {
  const direct = textField(obj, keys);
  if (direct) return direct;
  const params = obj.params;
  if (!params || typeof params !== "object" || Array.isArray(params)) return null;
  return textField(params as Record<string, unknown>, keys);
}

function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[truncated]";
  if (typeof value === "string") return scrubText(value).slice(0, MAX_STRING);
  if (typeof value === "number" || typeof value === "boolean" || value === null) return value;
  if (Array.isArray(value)) return value.slice(0, 50).map((item) => redact(item, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = isSecret(key) ? "[redacted]" : redact(item, depth + 1);
    }
    return out;
  }
  return undefined;
}

function isSecret(key: string): boolean {
  const name = key.toLowerCase().replace(/-/g, "_");
  return SECRET_NAMES.has(name) || SECRET_SUFFIXES.some((suffix) => name.endsWith(suffix));
}

function scrubText(text: string): string {
  return text
    .replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, "[redacted]")
    .replace(/\b(bearer)\s+[A-Za-z0-9._-]{8,}/gi, "$1 [redacted]");
}
