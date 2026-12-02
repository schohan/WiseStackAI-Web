import { type Db, ObjectId } from "mongodb";
import { BENCHMARKS_COLLECTION } from "../../features/benchmarks/workflows/runs/benchmark.schema";
import { AUDIT_ACTIONS, type AuditAction, type AuditLogEntry, type AuditLogQueryOptions } from "./audit.schema";

/** Most rows one export returns; narrow the filters for more. */
export const AUDIT_EXPORT_MAX = 50_000;

const REDACTED = "[redacted]";

/** Secrets: never shown, even to auditors. */
const SECRET_KEY = /(password|secret|token|authorization|api_?key|private_?key|credential|signing)/i;

/** Dataset content: auditors see that a case changed, not what customers put in it. */
const CONTENT_KEYS = new Set([
  "samples",
  "input",
  "expected",
  "expectedOutput",
  "reference",
  "referenceContexts",
  "context",
  "observation",
  "draftSamples",
]);

/** A copy of a before/after payload with secret-like and dataset-content fields masked. */
export function redactAuditPayload(value: unknown, depth = 0): unknown {
  if (depth > 8) return REDACTED;
  if (Array.isArray(value)) return value.map((item) => redactAuditPayload(item, depth + 1));
  if (value instanceof ObjectId || value instanceof Date) return value;
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = SECRET_KEY.test(key) || CONTENT_KEYS.has(key) ? REDACTED : redactAuditPayload(item, depth + 1);
    }
    return out;
  }
  return value;
}

export function redactAuditEntry(entry: AuditLogEntry): AuditLogEntry {
  return {
    ...entry,
    before: (redactAuditPayload(entry.before) as AuditLogEntry["before"]) ?? null,
    after: (redactAuditPayload(entry.after) as AuditLogEntry["after"]) ?? null,
  };
}

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/** Filters shared by the audit list and its export. */
export async function parseAuditQuery(
  db: Db,
  orgId: ObjectId,
  params: URLSearchParams,
  paging: { limit: number; offset: number },
): Promise<AuditLogQueryOptions | { error: string }> {
  const action = params.get("action");
  const actor = params.get("actorId");
  const workspace = params.get("workspaceId");
  if (action && !AUDIT_ACTIONS.includes(action as AuditAction)) return { error: "Invalid action filter" };
  if (actor && !ObjectId.isValid(actor)) return { error: "Invalid actor filter" };
  if (workspace && !ObjectId.isValid(workspace)) return { error: "Invalid workspace filter" };
  const from = parseDate(params.get("from"));
  const to = parseDate(params.get("to"));
  let workspaceFilter: AuditLogQueryOptions["workspace"];
  if (workspace) {
    const id = new ObjectId(workspace);
    const benchmarks = await db
      .collection(BENCHMARKS_COLLECTION)
      .find({ organizationId: orgId, presetId: id }, { projection: { _id: 1 } })
      .toArray();
    workspaceFilter = { id, benchmarkIds: benchmarks.map((b) => b._id as ObjectId) };
  }
  return {
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
    ...(action ? { action: action as AuditAction } : {}),
    ...(actor ? { actorId: new ObjectId(actor) } : {}),
    ...(params.get("resourceType") ? { resourceType: params.get("resourceType")! } : {}),
    ...(workspaceFilter ? { workspace: workspaceFilter } : {}),
    ...paging,
  };
}

/** Quotes a CSV cell and neutralises spreadsheet formulas (=, +, -, @). */
function csvCell(value: unknown): string {
  let text = value == null ? "" : typeof value === "string" ? value : value instanceof Date ? value.toISOString() : JSON.stringify(value);
  if (/^[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

export function auditEntriesToCsv(entries: AuditLogEntry[]): string {
  const header = ["timestamp", "action", "actorType", "actorId", "resourceType", "resourceId", "ip", "before", "after"];
  const rows = entries.map((entry) =>
    [
      entry.timestamp,
      entry.action,
      entry.actor.type,
      entry.actor.userId?.toString() ?? "",
      entry.resourceType,
      entry.resourceId?.toString() ?? "",
      entry.metadata?.ip ?? "",
      entry.before,
      entry.after,
    ]
      .map(csvCell)
      .join(","),
  );
  return `${[header.join(","), ...rows].join("\n")}\n`;
}
