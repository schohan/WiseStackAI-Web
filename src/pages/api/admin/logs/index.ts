import type { APIContext } from "astro";
import { ObjectId, type Db } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { lookupUserEmailsById } from "../../../../lib/modules/audit/audit-actor";
import {
  logSourcesFromEnv,
  queryLogFiles,
  type LogEntry,
  type LogOrder,
  type LogSort,
} from "../../../../lib/modules/admin/log-file";
import { AUTH_COLLECTIONS } from "../../../../lib/modules/auth/auth.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../../lib/modules/organization/organization.schema";
import { readLogConfig } from "../../../../lib/shared/log-config";

export const prerender = false;

const SORTS = new Set<LogSort>(["time", "tenant", "user", "action", "level"]);
const ORDERS = new Set<LogOrder>(["asc", "desc"]);

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseDate(value: string | null): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function clip(value: string | null, max = 200): string | undefined {
  const text = value?.trim() ?? "";
  if (!text) return undefined;
  return text.slice(0, max);
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  let sources;
  let sink = "stdout";
  try {
    const config = readLogConfig(process.env, import.meta.env.PROD);
    sink = config.sink;
    sources = logSourcesFromEnv(process.env);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Log configuration is invalid";
    return jsonResponse({ error: message, code: "LOG_CONFIG" }, 500);
  }

  const url = new URL(request.url);
  const sortParam = url.searchParams.get("sort");
  const orderParam = url.searchParams.get("order");
  const sort: LogSort = SORTS.has(sortParam as LogSort) ? (sortParam as LogSort) : "time";
  const order: LogOrder = ORDERS.has(orderParam as LogOrder) ? (orderParam as LogOrder) : "desc";
  const tenant = clip(url.searchParams.get("tenant"));
  const user = clip(url.searchParams.get("user"));
  const limit = Number(url.searchParams.get("limit") ?? "50");
  const offset = Number(url.searchParams.get("offset") ?? "0");

  try {
    const [tenantIds, userIds] = await Promise.all([
      tenantIdsForFilter(db, tenant),
      userIdsForFilter(db, user),
    ]);
    const result = queryLogFiles({
      sources,
      tenant,
      tenantIds,
      user,
      userIds,
      action: clip(url.searchParams.get("action")),
      level: clip(url.searchParams.get("level"), 32),
      service: clip(url.searchParams.get("service"), 64),
      workflow: clip(url.searchParams.get("workflow")),
      requestId: clip(url.searchParams.get("requestId")),
      q: clip(url.searchParams.get("q")),
      from: parseDate(url.searchParams.get("from")),
      to: parseDate(url.searchParams.get("to")),
      sort,
      order,
      limit,
      offset,
    });
    const entries = await attachNames(db, result.entries);
    const notice =
      result.files.length === 0
        ? sink === "file"
          ? "No log files found yet."
          : `Logs go to ${sink === "splunk" ? "Splunk" : "stdout as JSON"}, not to files. Read them with \`deploy/ops logs <env>\` or your platform's log viewer. This page reads log files, which are written only with LOG_SINK=file (local development).`
        : result.truncated
          ? "Showing the newest part of the log files. Older lines were left out of this read."
          : null;
    return jsonResponse({
      entries,
      total: result.total,
      scannedLines: result.scannedLines,
      truncated: result.truncated,
      files: result.files,
      directories: result.directories,
      sink,
      notice,
    });
  } catch {
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

async function tenantIdsForFilter(db: Db, tenant: string | undefined): Promise<string[]> {
  if (!tenant || tenant.length < 2) return [];
  const pattern = escapeRegex(tenant);
  const orgs = await db
    .collection<{ _id: ObjectId }>(ORGANIZATIONS_COLLECTION)
    .find(
      { $or: [{ name: { $regex: pattern, $options: "i" } }, { slug: { $regex: pattern, $options: "i" } }] },
      { projection: { _id: 1 }, limit: 25 },
    )
    .toArray();
  return orgs.map((org) => org._id.toString());
}

async function userIdsForFilter(db: Db, user: string | undefined): Promise<string[]> {
  if (!user || user.length < 3) return [];
  const users = await db
    .collection<{ _id: ObjectId }>(AUTH_COLLECTIONS.users)
    .find(
      { email: { $regex: escapeRegex(user), $options: "i" } },
      { projection: { _id: 1 }, limit: 25 },
    )
    .toArray();
  return users.map((userDoc) => userDoc._id.toString());
}

async function attachNames(
  db: Db,
  entries: LogEntry[],
): Promise<Array<LogEntry & { tenantName: string | null; userEmail: string | null }>> {
  const orgIds = [
    ...new Set(entries.map((entry) => entry.tenant).filter((id): id is string => Boolean(id && ObjectId.isValid(id)))),
  ];
  const [emails, orgs] = await Promise.all([
    lookupUserEmailsById(
      db,
      entries.map((entry) => entry.user),
    ),
    orgIds.length === 0
      ? Promise.resolve([])
      : db
          .collection<{ _id: ObjectId; name?: string }>(ORGANIZATIONS_COLLECTION)
          .find({ _id: { $in: orgIds.map((id) => new ObjectId(id)) } }, { projection: { name: 1 } })
          .toArray(),
  ]);
  const names = new Map(orgs.map((org) => [org._id.toString(), org.name ?? ""]));
  return entries.map((entry) => ({
    ...entry,
    tenantName: entry.tenant ? names.get(entry.tenant) || null : null,
    userEmail: entry.user ? emails.get(entry.user) ?? null : null,
  }));
}
