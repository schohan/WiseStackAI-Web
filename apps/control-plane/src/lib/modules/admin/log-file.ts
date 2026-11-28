import fs from "node:fs";
import path from "node:path";
import { readLogConfig } from "../../shared/log-config";

/**
 * Reads rotated JSON log files for the superadmin viewer.
 * Only regular files inside the configured log directory are opened.
 * Symlinks are skipped so a planted link cannot pull in another path.
 */

export const LOG_SORTS = ["time", "tenant", "user", "action", "level"] as const;
export type LogSort = (typeof LOG_SORTS)[number];
export type LogOrder = "asc" | "desc";

export type LogSource = {
  label: string;
  directory: string;
  fileName: string;
};

export type LogFileQuery = {
  sources: LogSource[];
  tenant?: string;
  tenantIds?: string[];
  user?: string;
  userIds?: string[];
  action?: string;
  level?: string;
  service?: string;
  workflow?: string;
  /** Exact request id. Also keeps lines that share its job id and have none. */
  requestId?: string;
  q?: string;
  from?: Date;
  to?: Date;
  sort?: LogSort;
  order?: LogOrder;
  limit?: number;
  offset?: number;
  maxBytes?: number;
  maxLines?: number;
};

export type LogEntry = {
  id: string;
  time: string | null;
  level: string;
  service: string | null;
  tenant: string | null;
  user: string | null;
  action: string;
  workflow: string | null;
  step: string | null;
  phase: string | null;
  message: string;
  requestId: string | null;
  /** Parameters sent on an outbound call. Null when the line has none. */
  params: unknown;
  jobId: string | null;
  sourceFile: string;
  fields: Record<string, unknown>;
};

export type LogFileRead = {
  entries: LogEntry[];
  total: number;
  scannedLines: number;
  truncated: boolean;
  files: string[];
  directories: string[];
};

const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;
const DEFAULT_MAX_LINES = 20_000;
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

const LEVEL_RANK: Record<string, number> = {
  trace: 10,
  debug: 20,
  info: 30,
  warn: 40,
  error: 50,
  fatal: 60,
  raw: 0,
};

type ParsedLine = LogEntry & { timeMs: number | null; seq: number };

type FileRef = {
  path: string;
  fileName: string;
  serviceLabel: string;
  directory: string;
  mtime: number;
  index: number;
};

export function logSourcesFromEnv(env: NodeJS.ProcessEnv = process.env): LogSource[] {
  const control = readLogConfig(env, false);
  const execDirectory = (env.EXEC_LOG_DIR ?? "").trim() || control.file.directory;
  const explicitExecName = (env.EXEC_LOG_FILE_NAME ?? "").trim();
  const execFileName = explicitExecName || "execution-plane.log";
  const sources: LogSource[] = [
    {
      label: "control-plane",
      directory: control.file.directory,
      fileName: control.file.fileName,
    },
    {
      label: "execution-plane",
      directory: execDirectory,
      fileName: execFileName,
    },
  ];
  // The execution plane uses LOG_FILE_NAME when its own file name is unset.
  // Skip that extra name when both processes share one directory: it is the
  // control-plane file, and reading it twice would repeat every line.
  const sharedName = (env.LOG_FILE_NAME ?? "").trim();
  const sameDirectory = path.resolve(execDirectory) === path.resolve(control.file.directory);
  if (!explicitExecName && sharedName && sharedName !== execFileName && !sameDirectory) {
    sources.push({
      label: "execution-plane",
      directory: execDirectory,
      fileName: sharedName,
    });
  }
  return dedupeSources(sources);
}

/** Shown when the logs page has no lines to list. */
export function logDirectoryNotice(
  read: Pick<LogFileRead, "files" | "directories">,
  env: NodeJS.ProcessEnv = process.env,
): string | null {
  if (read.files.length > 0) return null;
  const controlSink = (env.LOG_SINK ?? "stdout").trim().toLowerCase();
  const execSink = (env.EXEC_LOG_SINK ?? env.LOG_SINK ?? "stdout").trim().toLowerCase();
  if (controlSink !== "file" && execSink !== "file") {
    return "File logging is off. Set LOG_SINK=file on the web process and EXEC_LOG_SINK=file on the execution plane, then restart both. Lines already in the log directory still show up.";
  }
  if (read.directories.length === 0) {
    return "The log directory is not there yet. It is created when a process writes its first file line.";
  }
  return "No log lines in the shared log directory yet.";
}

export function queryLogFiles(query: LogFileQuery): LogFileRead {
  const sort = query.sort ?? "time";
  const order = query.order ?? "desc";
  const limit = clamp(query.limit ?? 50, 1, 200);
  const offset = Math.max(0, query.offset ?? 0);
  const maxBytes = clamp(query.maxBytes ?? DEFAULT_MAX_BYTES, 1, 32 * 1024 * 1024);
  const maxLines = clamp(query.maxLines ?? DEFAULT_MAX_LINES, 1, 50_000);

  const files = collectFiles(query.sources);
  const directories = existingDirectories(query.sources);
  const budget = { remaining: maxBytes };
  const parsed: ParsedLine[] = [];
  let truncated = false;
  let scannedLines = 0;
  const readNames: string[] = [];

  for (const file of files) {
    if (parsed.length >= maxLines || budget.remaining <= 0) {
      truncated = true;
      break;
    }
    const read = readTail(file.path, budget.remaining);
    if (!read) continue;
    budget.remaining -= read.bytes;
    if (read.truncatedFile) truncated = true;
    readNames.push(file.fileName);
    const lines = read.text.split(/\r?\n/).filter((line) => line.trim().length > 0);
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      scannedLines += 1;
      parsed.push(parseLine(lines[index], file, parsed.length));
      if (parsed.length >= maxLines) {
        truncated = true;
        break;
      }
    }
  }

  const filtered = withRelatedJobLines(
    parsed.filter((entry) => matches(entry, query)),
    parsed,
    query,
  );
  filtered.sort((a, b) => compareEntries(a, b, sort, order));
  const page = filtered.slice(offset, offset + limit).map(toPublic);

  return {
    entries: page,
    total: filtered.length,
    scannedLines,
    truncated,
    files: readNames,
    directories,
  };
}

function dedupeSources(sources: LogSource[]): LogSource[] {
  const seen = new Set<string>();
  const unique: LogSource[] = [];
  for (const source of sources) {
    const key = `${path.resolve(source.directory)}:${source.fileName}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(source);
  }
  return unique;
}

function existingDirectories(sources: LogSource[]): string[] {
  const found: string[] = [];
  for (const source of sources) {
    if (!source.directory.trim()) continue;
    const root = path.resolve(source.directory);
    try {
      if (!fs.statSync(root).isDirectory()) continue;
      const real = fs.realpathSync(root);
      if (!found.includes(real)) found.push(real);
    } catch {
      continue;
    }
  }
  return found;
}

function collectFiles(sources: LogSource[]): FileRef[] {
  const refs: FileRef[] = [];
  const seen = new Set<string>();
  for (const source of sources) {
    for (const file of filesForSource(source)) {
      if (seen.has(file.path)) continue;
      seen.add(file.path);
      refs.push(file);
    }
  }
  refs.sort((a, b) => b.mtime - a.mtime || a.index - b.index);
  return refs;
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
        fileName: item.name,
        serviceLabel: source.label,
        directory: realRoot,
        mtime: stat.mtimeMs,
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

function readTail(
  filePath: string,
  budget: number,
): { text: string; bytes: number; truncatedFile: boolean } | null {
  let fd: number | null = null;
  try {
    const size = fs.statSync(filePath).size;
    if (size <= 0 || budget <= 0) return null;
    const bytes = Math.min(size, budget);
    const start = size - bytes;
    fd = fs.openSync(filePath, "r");
    const buffer = Buffer.alloc(bytes);
    fs.readSync(fd, buffer, 0, bytes, start);
    let text = buffer.toString("utf8");
    if (start > 0) {
      const newline = text.indexOf("\n");
      text = newline >= 0 ? text.slice(newline + 1) : "";
    }
    return { text, bytes, truncatedFile: start > 0 };
  } catch {
    return null;
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

function parseLine(line: string, file: FileRef, seq: number): ParsedLine {
  const sourceFile = file.fileName;
  const id = `${file.serviceLabel}:${sourceFile}:${seq}`;
  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    parsed = null;
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    const message = scrubText(line.trim()).slice(0, MAX_STRING);
    return {
      id,
      time: null,
      timeMs: null,
      level: "raw",
      service: file.serviceLabel,
      tenant: null,
      user: null,
      action: "log",
      workflow: null,
      step: null,
      phase: null,
      message,
      requestId: null,
      params: null,
      jobId: null,
      sourceFile,
      fields: { line: message },
      seq,
    };
  }
  const obj = redact(parsed) as Record<string, unknown>;
  const timed = parseTime(obj);
  const action =
    textField(obj, ["action"]) ??
    textField(obj, ["msg", "event", "message"]) ??
    textField(obj, ["step"]) ??
    "log";
  return {
    id,
    time: timed.iso,
    timeMs: timed.ms,
    level: normalizeLevel(obj.level),
    service: textField(obj, ["service"]) ?? file.serviceLabel,
    tenant: textFieldNested(obj, ["orgId", "org_id", "organizationId", "organization_id"]),
    user: textFieldNested(obj, ["userId", "user_id", "actorId", "actor_id"]),
    action,
    workflow: textField(obj, ["workflow"]),
    step: textField(obj, ["step"]),
    phase: textField(obj, ["phase"]),
    message: messageOf(obj, action),
    requestId: requestIdOf(obj),
    params: "params" in obj ? (obj.params ?? null) : null,
    jobId: textFieldNested(obj, ["jobId", "job_id", "runId", "run_id"]),
    sourceFile,
    fields: obj,
    seq,
  };
}

function messageOf(obj: Record<string, unknown>, action: string): string {
  const error = textField(obj, ["errorMessage", "error_message", "detail"]);
  if (error) return error;
  const msg = textField(obj, ["msg", "message", "event"]) ?? "";
  if (msg && msg !== action) return msg;
  return [textField(obj, ["phase"]), textField(obj, ["step"]), textField(obj, ["status"])]
    .filter((part): part is string => Boolean(part))
    .join(" · ");
}

function matches(entry: ParsedLine, query: LogFileQuery): boolean {
  if (!matchesTenant(entry, query)) return false;
  if (!matchesUser(entry, query)) return false;
  if (query.action?.trim() && !includesAny(query.action, [entry.action, entry.step, entry.phase, entry.message])) {
    return false;
  }
  if (query.level?.trim() && normalizeLevel(query.level) !== entry.level) return false;
  if (query.service?.trim() && (entry.service ?? "").toLowerCase() !== query.service.trim().toLowerCase()) {
    return false;
  }
  if (query.workflow?.trim() && !includes(entry.workflow, query.workflow)) return false;
  if (!matchesRequestId(entry, query)) return false;
  if (query.from && (entry.timeMs === null || entry.timeMs < query.from.getTime())) return false;
  if (query.to && (entry.timeMs === null || entry.timeMs > query.to.getTime())) return false;
  if (query.q?.trim()) {
    const found = includesAny(query.q, [
      entry.action,
      entry.message,
      entry.tenant,
      entry.user,
      entry.workflow,
      entry.step,
      entry.phase,
      entry.requestId,
      entry.jobId,
      paramsText(entry.params),
      entry.level,
      entry.service,
      entry.sourceFile,
    ]);
    if (!found) return false;
  }
  return true;
}

function matchesRequestId(entry: ParsedLine, query: LogFileQuery): boolean {
  const needle = query.requestId?.trim().toLowerCase() ?? "";
  if (!needle) return true;
  return (entry.requestId ?? "").toLowerCase() === needle;
}

/**
 * Execution-plane lines do not copy x-request-id yet.
 * A request filter also keeps lines that share a matched job id and name no request of their own.
 * A line that already names a different request stays out.
 */
function withRelatedJobLines(matched: ParsedLine[], parsed: ParsedLine[], query: LogFileQuery): ParsedLine[] {
  const needle = query.requestId?.trim().toLowerCase() ?? "";
  if (!needle) return matched;
  const jobIds = new Set(matched.map((entry) => entry.jobId).filter((id): id is string => Boolean(id)));
  if (jobIds.size === 0) return matched;
  const seen = new Set(matched.map((entry) => entry.id));
  const related = parsed.filter((entry) => {
    if (seen.has(entry.id) || !entry.jobId || !jobIds.has(entry.jobId)) return false;
    if (entry.requestId) return false;
    return matches(entry, { ...query, requestId: undefined });
  });
  return matched.concat(related);
}

function matchesTenant(entry: ParsedLine, query: LogFileQuery): boolean {
  const needle = query.tenant?.trim() ?? "";
  const ids = query.tenantIds ?? [];
  if (!needle && ids.length === 0) return true;
  const value = entry.tenant ?? "";
  if (needle && value.toLowerCase().includes(needle.toLowerCase())) return true;
  return ids.some((id) => id === value);
}

function matchesUser(entry: ParsedLine, query: LogFileQuery): boolean {
  const needle = query.user?.trim() ?? "";
  const ids = query.userIds ?? [];
  if (!needle && ids.length === 0) return true;
  const value = entry.user ?? "";
  if (needle && value.toLowerCase().includes(needle.toLowerCase())) return true;
  if (needle && includes(textField(entry.fields, ["email", "userEmail", "user_email"]), needle)) return true;
  return Boolean(value) && ids.includes(value);
}

function compareEntries(a: ParsedLine, b: ParsedLine, sort: LogSort, order: LogOrder): number {
  const direction = order === "asc" ? 1 : -1;
  if (sort === "time") {
    if (a.timeMs === null && b.timeMs === null) return a.seq - b.seq;
    if (a.timeMs === null) return 1;
    if (b.timeMs === null) return -1;
    const diff = a.timeMs - b.timeMs;
    if (diff === 0) return order === "desc" ? a.seq - b.seq : b.seq - a.seq;
    return diff * direction;
  }
  if (sort === "level") {
    const diff = (LEVEL_RANK[a.level] ?? 0) - (LEVEL_RANK[b.level] ?? 0);
    if (diff === 0) return order === "desc" ? a.seq - b.seq : b.seq - a.seq;
    return diff * direction;
  }
  const av = sort === "tenant" ? a.tenant : sort === "user" ? a.user : a.action;
  const bv = sort === "tenant" ? b.tenant : sort === "user" ? b.user : b.action;
  if (!av && !bv) return a.seq - b.seq;
  if (!av) return 1;
  if (!bv) return -1;
  const diff = av.localeCompare(bv, undefined, { sensitivity: "base", numeric: true });
  if (diff === 0) return order === "desc" ? a.seq - b.seq : b.seq - a.seq;
  return diff * direction;
}

function toPublic(entry: ParsedLine): LogEntry {
  const { timeMs: _timeMs, seq: _seq, ...publicEntry } = entry;
  return publicEntry;
}

function parseTime(obj: Record<string, unknown>): { iso: string | null; ms: number | null } {
  const value = obj.time ?? obj.timestamp ?? obj.ts;
  if (typeof value === "number" && Number.isFinite(value)) {
    const ms = value < 1e12 ? value * 1000 : value;
    return { iso: new Date(ms).toISOString(), ms };
  }
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value);
    if (!Number.isNaN(ms)) return { iso: new Date(ms).toISOString(), ms };
  }
  return { iso: null, ms: null };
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

function paramsText(value: unknown): string {
  if (value == null) return "";
  try {
    return JSON.stringify(value);
  } catch {
    return "";
  }
}

function includes(value: string | null | undefined, needle: string): boolean {
  return (value ?? "").toLowerCase().includes(needle.trim().toLowerCase());
}

function includesAny(needle: string, values: Array<string | null>): boolean {
  const wanted = needle.trim().toLowerCase();
  return values.some((value) => (value ?? "").toLowerCase().includes(wanted));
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

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, Math.floor(value)));
}
