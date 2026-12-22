import { byCallOrder, callTime, lineIds, lineProblem, lineStart, lineTime, normalizeLevel, parseLogObject, queueJobIdOf, readLogLines, requestLines, toLogEntry, type LogEntry } from "./log-file";
import { changesSomething, requestNameOf, requestTypeOf, type RequestType } from "./request-type";

/**
 * Search over the rotating log files: one row per request (or per job nobody's request started), with
 * the counts behind the chart. It reads the files on every search, which suits a few hundred MB; past
 * that, connect Grafana.
 */

/** ok; warning: refused (4xx) or something logged a warning; error: 5xx, or anything logged an error. */
export type LogOutcome = "ok" | "warning" | "error";
export type LogSort = "time" | "duration";

export type LogSearch = {
  files: string[];
  from?: number;
  to?: number;
  orgIds?: string[];
  /** Members of `orgIds`: their requests that name no organization, such as sign-ins, count too. */
  memberIds?: string[];
  userIds?: string[];
  /** Exact request or job id. The time range doesn't apply to it. */
  requestId?: string;
  type?: RequestType;
  changesOnly?: boolean;
  /** "problems": warnings and errors. */
  outcome?: "problems" | "error";
  q?: string;
  sort?: LogSort;
  order?: "asc" | "desc";
  limit: number;
  offset: number;
  maxBytes?: number;
};

export type RequestSummary = {
  /** Request id, or the job id when no request started the job. */
  id: string;
  startedAt: number;
  name: string | null;
  type: RequestType;
  method: string | null;
  path: string | null;
  status: number | null;
  durationMs: number | null;
  outcome: LogOutcome;
  /** What went wrong, from its worst line. */
  problem: string | null;
  jobs: number;
  lines: number;
  orgId: string | null;
  userId: string | null;
};

export type LogBucket = { start: number; ok: number; warning: number; error: number };

export type LogTotals = {
  total: number;
  warning: number;
  error: number;
  /** Matches per type with the type filter left out, so the other types stay on offer. */
  types: Partial<Record<RequestType, number>>;
  buckets: LogBucket[];
  bucketMs: number;
  /** The files hold more than was read; counts are for the newest part. */
  truncated: boolean;
};

const DEFAULT_MAX_BYTES = 128 * 1024 * 1024;
/**
 * A job may run well after the request that started it. Read on past the end of the range to see how it
 * ended, and from before its start, so a job of an earlier request isn't taken for a request of its own.
 */
const FOLLOW_UP_MS = 60 * 60_000;
const MAX_LINES_KEPT = 50_000;
const MINUTE = 60_000;
const BUCKETS = [1, 2, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1440, 2880, 10080].map((minutes) => minutes * MINUTE);
const MAX_BUCKETS = 48;
const LEVEL_OUTCOME: Record<string, LogOutcome> = { warn: "warning", error: "error", fatal: "error" };
const RANK: Record<LogOutcome, number> = { ok: 0, warning: 1, error: 2 };
/** Lines written before 2026-12 say `GET /api/orgs/[orgId]/dashboard` in the message. */
const OLD_REQUEST_LINE = /^(GET|POST|PUT|PATCH|DELETE) (\/\S+)$/;

/** Everything known about one request so far. */
type Trace = {
  id: string;
  startedAt: number;
  lastAt: number;
  method: string | null;
  path: string | null;
  jobType: string | null;
  status: number | null;
  requestMs: number | null;
  outcome: LogOutcome;
  problem: string | null;
  queueJobs: Set<string>;
  lines: number;
  orgIds: Set<string>;
  userIds: Set<string>;
  /** One of its lines contains the search text. */
  mentionsText: boolean;
};

/** Adds a line to its request. A line of no request or job (a process starting) gets a trace of its own. */
function collect(traces: Map<string, Trace>, line: Record<string, unknown>, time: number, text: string, needle: string): Trace {
  const { requestId, jobId, orgId, userId } = lineIds(line);
  const id = requestId ?? jobId ?? "";
  const start = lineStart(line) ?? time;

  let trace = traces.get(id);
  if (!trace) {
    trace = {
      id, startedAt: start, lastAt: time, method: null, path: null, jobType: null, status: null, requestMs: null,
      outcome: "ok", problem: null, queueJobs: new Set(), lines: 0, orgIds: new Set(), userIds: new Set(),
      mentionsText: needle === "",
    };
    if (id) traces.set(id, trace);
  }
  trace.lines += 1;
  trace.startedAt = Math.min(trace.startedAt, start);
  trace.lastAt = Math.max(trace.lastAt, time);
  if (orgId) trace.orgIds.add(orgId);
  if (userId) trace.userIds.add(userId);
  if (typeof line.jobType === "string") {
    trace.jobType ??= line.jobType;
    const queueJob = queueJobIdOf(line);
    if (queueJob) trace.queueJobs.add(queueJob);
  }
  if (!trace.mentionsText) trace.mentionsText = text.toLowerCase().includes(needle);

  if (line.msg === "request" && typeof line.path === "string") {
    trace.method = typeof line.method === "string" ? line.method : null;
    trace.path = line.path;
    trace.status = typeof line.status === "number" ? line.status : null;
    trace.requestMs = typeof line.durationMs === "number" ? line.durationMs : null;
  } else if (!trace.path && typeof line.msg === "string") {
    const old = OLD_REQUEST_LINE.exec(line.msg);
    if (old) [, trace.method, trace.path] = old as unknown as [string, string, string];
  }

  const outcome = LEVEL_OUTCOME[normalizeLevel(line.level)] ?? "ok";
  // The first line that bad, since the closing "request" line only repeats it.
  if (RANK[outcome] > RANK[trace.outcome]) {
    trace.outcome = outcome;
    trace.problem = lineProblem(line);
  }
  return trace;
}

function toSummary(trace: Trace): RequestSummary {
  const call = { method: trace.method, path: trace.path, jobType: trace.jobType };
  return {
    id: trace.id,
    startedAt: trace.startedAt,
    name: requestNameOf(call),
    type: requestTypeOf(call),
    method: trace.method,
    path: trace.path,
    status: trace.status,
    durationMs: trace.requestMs ?? (trace.jobType ? trace.lastAt - trace.startedAt : null),
    outcome: trace.outcome,
    problem: trace.problem,
    jobs: trace.queueJobs.size,
    lines: trace.lines,
    orgId: [...trace.orgIds][0] ?? null,
    userId: [...trace.userIds][0] ?? null,
  };
}

const overlaps = (found: Iterable<string>, wanted: string[]) => [...found].some((id) => wanted.includes(id));

/** Every filter about who and what, except type. */
function matchesTrace(trace: Trace, search: LogSearch): boolean {
  if (search.orgIds) {
    const ofMember = trace.orgIds.size === 0 && overlaps(trace.userIds, search.memberIds ?? []);
    if (!ofMember && !overlaps(trace.orgIds, search.orgIds)) return false;
  }
  if (search.userIds && !overlaps(trace.userIds, search.userIds)) return false;
  return !search.changesOnly || changesSomething(trace);
}

function matchesOutcome(outcome: LogOutcome, wanted: LogSearch["outcome"]): boolean {
  return !wanted || outcome === "error" || (wanted === "problems" && outcome === "warning");
}

function inRange(time: number, { requestId, from = 0, to = Number.POSITIVE_INFINITY }: LogSearch): boolean {
  return requestId !== undefined || (time >= from && time <= to);
}

function needleOf(search: LogSearch): string {
  return search.q?.trim().toLowerCase() ?? "";
}

type Visit = (line: Record<string, unknown>, time: number, raw: string) => void;

async function read(search: LogSearch, visit: Visit): Promise<{ truncated: boolean }> {
  const end = search.to === undefined || search.requestId ? Number.POSITIVE_INFINITY : search.to + FOLLOW_UP_MS;
  const parse = (raw: string) => {
    const line = parseLogObject(raw);
    const time = line && lineTime(line);
    if (line && time !== null && time <= end) visit(line, time, raw);
  };
  if (search.requestId) {
    for (const raw of await requestLines({ files: search.files }, search.requestId)) parse(raw);
    return { truncated: false };
  }
  const from = search.from === undefined ? undefined : search.from - FOLLOW_UP_MS;
  return readLogLines({ files: search.files, from, maxBytes: search.maxBytes ?? DEFAULT_MAX_BYTES }, parse);
}

function totals(items: { time: number; outcome: LogOutcome }[], search: LogSearch): Omit<LogTotals, "types" | "truncated"> {
  const times = items.map((item) => item.time);
  const ranged = !search.requestId;
  const first = (ranged ? search.from : undefined) ?? times.reduce((a, b) => Math.min(a, b), Number.POSITIVE_INFINITY);
  const last = (ranged ? search.to : undefined) ?? Math.max(Date.now(), first);
  const buckets: LogBucket[] = [];
  let bucketMs = BUCKETS[0]!;
  if (items.length > 0) {
    const span = last - first;
    bucketMs = BUCKETS.find((size) => span / size <= MAX_BUCKETS) ?? Math.ceil(span / MAX_BUCKETS);
    const start = Math.floor(first / bucketMs) * bucketMs;
    for (let at = start; at <= last; at += bucketMs) buckets.push({ start: at, ok: 0, warning: 0, error: 0 });
    for (const { time, outcome } of items) {
      const bucket = buckets[Math.floor((time - start) / bucketMs)];
      if (bucket) bucket[outcome] += 1;
    }
  }
  return {
    total: items.length,
    warning: items.filter((item) => item.outcome === "warning").length,
    error: items.filter((item) => item.outcome === "error").length,
    buckets,
    bucketMs,
  };
}

export async function searchRequests(search: LogSearch): Promise<LogTotals & { requests: RequestSummary[] }> {
  const traces = new Map<string, Trace>();
  const needle = needleOf(search);
  const { truncated } = await read(search, (line, time, raw) => void collect(traces, line, time, raw, needle));

  const types: LogTotals["types"] = {};
  const matched: RequestSummary[] = [];
  for (const trace of traces.values()) {
    if (!trace.mentionsText || !matchesTrace(trace, search) || !matchesOutcome(trace.outcome, search.outcome)) continue;
    if (!inRange(trace.startedAt, search)) continue;
    const summary = toSummary(trace);
    types[summary.type] = (types[summary.type] ?? 0) + 1;
    if (!search.type || summary.type === search.type) matched.push(summary);
  }

  const direction = search.order === "asc" ? 1 : -1;
  matched.sort((a, b) =>
    search.sort === "duration"
      ? direction * ((a.durationMs ?? -1) - (b.durationMs ?? -1)) || b.startedAt - a.startedAt
      : direction * (a.startedAt - b.startedAt),
  );
  return {
    ...totals(matched.map(({ startedAt, outcome }) => ({ time: startedAt, outcome })), search),
    types,
    truncated,
    requests: matched.slice(search.offset, search.offset + search.limit),
  };
}

/** Every line on its own, including those of no request: processes starting, maintenance, crashes. */
export async function searchLines(search: LogSearch): Promise<LogTotals & { entries: LogEntry[] }> {
  const traces = new Map<string, Trace>();
  const needle = needleOf(search);
  let kept: { raw: string; time: number; start: number; end: number; outcome: LogOutcome; trace: Trace }[] = [];
  let dropped = false;
  const { truncated } = await read(search, (line, written, raw) => {
    const trace = collect(traces, line, written, "", "");
    const { start, end } = callTime(line);
    const outcome = LEVEL_OUTCOME[normalizeLevel(line.level)] ?? "ok";
    if (!inRange(start, search) || !matchesOutcome(outcome, search.outcome)) return;
    if (needle && !raw.toLowerCase().includes(needle)) return;
    kept.push({ raw, time: start, start, end, outcome, trace });
    if (kept.length >= MAX_LINES_KEPT * 2) {
      kept = kept.slice(-MAX_LINES_KEPT);
      dropped = true;
    }
  });

  // Whether a line belongs is known only now: its request's other lines may name the customer.
  const types: LogTotals["types"] = {};
  const typeOf = new Map<Trace, RequestType | null>();
  const matched = kept.filter(({ trace }) => {
    let type = typeOf.get(trace);
    if (type === undefined) {
      type = matchesTrace(trace, search) ? toSummary(trace).type : null;
      typeOf.set(trace, type);
    }
    if (type === null) return false;
    types[type] = (types[type] ?? 0) + 1;
    return !search.type || type === search.type;
  });
  matched.sort(byCallOrder);
  // Reversed whole, so lines of the same millisecond are newest first too.
  if (search.order !== "asc") matched.reverse();
  return {
    ...totals(matched, search),
    types,
    truncated: truncated || dropped,
    entries: matched.slice(search.offset, search.offset + search.limit).map(({ raw }) => toLogEntry(raw)),
  };
}

/** One request or job from start to finish, or null when the files have nothing under that id. */
export async function readRequest(
  files: string[],
  id: string,
  maxLines = 1_000,
): Promise<{ request: RequestSummary; jobIds: string[]; entries: LogEntry[]; total: number } | null> {
  const raws = await requestLines({ files }, id);
  const traces = new Map<string, Trace>();
  for (const raw of raws) {
    const line = parseLogObject(raw)!;
    collect(traces, line, lineTime(line) ?? 0, "", "");
  }
  const all = [...traces.values()];
  if (all.length === 0) return null;
  // The request comes before the jobs it queued; those lines may stand apart when they name no request.
  const [main, ...rest] = all.sort((a, b) => Number(Boolean(b.path)) - Number(Boolean(a.path)) || a.startedAt - b.startedAt);
  for (const other of rest) absorb(main!, other);
  return { request: toSummary(main!), jobIds: [...main!.queueJobs], entries: raws.slice(0, maxLines).map(toLogEntry), total: raws.length };
}

function absorb(main: Trace, other: Trace): void {
  main.lines += other.lines;
  main.startedAt = Math.min(main.startedAt, other.startedAt);
  main.lastAt = Math.max(main.lastAt, other.lastAt);
  for (const id of other.queueJobs) main.queueJobs.add(id);
  for (const id of other.orgIds) main.orgIds.add(id);
  for (const id of other.userIds) main.userIds.add(id);
  if (RANK[other.outcome] > RANK[main.outcome]) {
    main.outcome = other.outcome;
    main.problem = other.problem;
  }
}
