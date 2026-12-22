/**
 * `main.mjs trace`: reads the rotating log files and prints what happened, for an operator with a
 * support ticket and a terminal. Needs no database and changes nothing.
 *
 *   trace <request-id | job-id>        every line of that request and the jobs it started, in order
 *   trace <org, user or record id>     the requests and jobs that mention it, newest last
 *   trace --errors                     the requests and jobs that went wrong
 *     --since 2h                       only the last 30m, 2h, 3d...
 *     --limit 50                       how many requests to list
 *     --json                           the matching log lines as they are, for jq
 */
import { parseArgs } from "node:util";
import { byCallOrder, callTime, lineStart, logFilesOldestFirst, parseLogObject, queueJobIdOf, readLogLines, requestLines, type LogRead } from "../lib/modules/admin/log-file";

type Line = Record<string, unknown> & { time: number; level: number; msg?: string };

interface TraceOptions {
  id?: string;
  errors: boolean;
  since?: number;
  limit: number;
  json: boolean;
}

const LEVELS: Record<number, string> = { 10: "TRACE", 20: "DEBUG", 30: "INFO", 40: "WARN", 50: "ERROR", 60: "FATAL" };
const UNITS: Record<string, number> = { m: 60_000, h: 3_600_000, d: 86_400_000 };
/** Shown in the line's own columns, or the same on every line. */
const HIDDEN = new Set(["time", "level", "msg", "role", "service", "host", "pid", "requestId", "traceId", "spanId", "err"]);

function parseOptions(args: string[], now: number): TraceOptions {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      errors: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      since: { type: "string" },
      limit: { type: "string", default: "50" },
    },
  });
  const since = values.since === undefined ? undefined : /^(\d+)([mhd])$/.exec(values.since);
  if (since === null) throw new Error("--since takes a number of minutes, hours or days, such as 30m, 2h or 3d.");
  const limit = Number(values.limit);
  if (!Number.isInteger(limit) || limit < 1) throw new Error("--limit takes a whole number, 1 or more.");
  const [id, ...extra] = positionals;
  if (extra.length > 0 || Boolean(id) === values.errors) throw new Error("Give one id, or --errors.");
  return {
    id,
    errors: values.errors,
    limit,
    json: values.json,
    ...(since ? { since: now - Number(since[1]) * UNITS[since[2]!]! } : {}),
  };
}

/** The log lines `wanted` accepts, in the order things began. */
async function readLines(read: LogRead, wanted: (line: Line, raw: string) => boolean): Promise<Line[]> {
  const found: Line[] = [];
  await readLogLines(read, (raw) => {
    const line = parseLine(raw);
    if (line && line.time >= (read.from ?? 0) && wanted(line, raw)) found.push(line);
  });
  return found.sort((a, b) => byCallOrder(callTime(a), callTime(b)));
}

function parseLine(raw: string): Line | null {
  const line = parseLogObject(raw);
  return line && typeof line.time === "number" ? (line as Line) : null;
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

function show(value: unknown): string {
  if (typeof value !== "string") return JSON.stringify(value) ?? "";
  return /\s/.test(value) ? JSON.stringify(value) : value;
}

function errorText(line: Line): string {
  const err = line.err as { type?: unknown; message?: unknown } | string | undefined;
  if (!err) return "";
  return typeof err === "string" ? err : `${text(err.type) || "Error"}: ${text(err.message)}`;
}

function formatLine(line: Line, startedAt: number): string {
  const start = lineStart(line) ?? line.time;
  const clock = new Date(start).toISOString().slice(11, 23);
  const offset = `+${((start - startedAt) / 1000).toFixed(3)}s`;
  const fields = Object.entries(line)
    .filter(([key]) => !HIDDEN.has(key))
    .map(([key, value]) => `${key}=${show(value)}`)
    .join(" ");
  const head = `${clock} ${offset.padStart(10)}  ${text(line.role).padEnd(9)} ${(LEVELS[line.level] ?? "?").padEnd(5)} ${line.msg ?? ""}`;
  const stack = (line.err as { stack?: unknown } | undefined)?.stack;
  const detail = text(stack) || errorText(line);
  return [
    fields ? `${head}  ${fields}` : head,
    ...(detail ? detail.split("\n").map((row) => `${" ".repeat(12)}${row}`) : []),
  ].join("\n");
}

const startOf = (lines: Line[]) => Math.min(...lines.map((line) => lineStart(line) ?? line.time));

function timeline(lines: Line[]): string {
  const startedAt = startOf(lines);
  const unique = (values: string[]) => [...new Set(values.filter(Boolean))].join(", ") || "-";
  const list = (key: string) => unique(lines.map((line) => text(line[key])));
  const seconds = ((Math.max(...lines.map((line) => line.time)) - startedAt) / 1000).toFixed(1);
  const problems = lines.filter((line) => line.level >= 40).length;
  return [
    `Request       ${list("requestId")}`,
    `Organization  ${list("orgId")}`,
    `User          ${list("userId")}`,
    `Jobs          ${unique(lines.map((line) => queueJobIdOf(line) ?? ""))}`,
    `Started       ${new Date(startedAt).toISOString()} (UTC), over ${seconds}s, ${lines.length} lines, ${problems} warnings or errors`,
    "",
    ...lines.map((line) => formatLine(line, startedAt)),
  ].join("\n");
}

/** One row per request: enough to pick the one to trace. */
function summary(lines: Line[], limit: number): string {
  const requests = new Map<string, Line[]>();
  for (const line of lines) {
    const id = text(line.requestId) || "(no request)";
    requests.set(id, [...(requests.get(id) ?? []), line]);
  }
  const rows = [...requests].slice(-limit).map(([id, own]) => {
    const asked = own.find((line) => line.msg === "request");
    const worst = own.reduce((a, b) => (b.level > a.level ? b : a));
    const what = asked
      ? `${text(asked.method)} ${text(asked.path)} ${String(asked.status)} ${String(asked.durationMs)}ms`
      : `${text(own[0]!.role)}: ${own[0]!.msg ?? ""}`;
    const why = worst.level >= 40 ? errorText(worst) || text(worst.error) || text(worst.code) || worst.msg : "";
    return [
      new Date(startOf(own)).toISOString(),
      (LEVELS[worst.level] ?? "?").padEnd(5),
      id,
      what,
      ...(why && why !== "request" ? [`- ${why.split("\n")[0]}`] : []),
    ].join("  ");
  });
  const hidden = requests.size - rows.length;
  return [
    ...(hidden > 0 ? [`${hidden} older not shown (--limit).`] : []),
    ...rows,
    "",
    "Trace one with: trace <request-id>",
  ].join("\n");
}

async function lookUp(options: TraceOptions, files: string[]): Promise<{ lines: Line[]; one: boolean }> {
  const read = { files, from: options.since };
  const { id } = options;
  if (!id) return { lines: await readLines(read, (line) => line.level >= 40), one: false };

  const own = (await requestLines(read, id)).map(parseLine).filter((line) => line !== null);
  if (own.length > 0) return { lines: own, one: true };
  return { lines: await readLines(read, (_line, raw) => raw.includes(id)), one: false };
}

/** Runs the command and returns the exit code: 1 when nothing matched, 2 when it was asked wrongly. */
export async function trace(
  args: string[],
  env: NodeJS.ProcessEnv = process.env,
  print: (text: string) => void = console.log,
): Promise<number> {
  let options: TraceOptions;
  try {
    options = parseOptions(args, Date.now());
  } catch (err) {
    print(`${(err as Error).message}\nUsage: trace <request, job, organization or user id> | --errors  [--since 2h] [--limit 50] [--json]`);
    return 2;
  }
  const { directory, files } = logFilesOldestFirst(env);
  if (files.length === 0) {
    print(`No log files in ${directory}. Files are written unless Grafana (MONITORING=1) or Splunk collects the logs, or LOG_FILE_FALLBACK=off.`);
    return 1;
  }
  const { lines, one } = await lookUp(options, files);
  if (lines.length === 0) {
    print(options.errors ? "No warnings or errors in that time." : `Nothing about ${options.id} in the log files. They may have rotated past it.`);
    return options.errors ? 0 : 1;
  }
  if (options.json) for (const line of lines) print(JSON.stringify(line));
  else print(one ? timeline(lines) : summary(lines, options.limit));
  return 0;
}
