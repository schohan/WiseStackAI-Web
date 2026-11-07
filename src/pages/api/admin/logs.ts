import type { APIContext } from "astro";
import { ObjectId, type Db } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../lib/middleware";
import { lookupUserEmailsById } from "../../../lib/modules/audit/audit-actor";
import {
  LOG_SORTS,
  logDirectoryNotice,
  logSourcesFromEnv,
  queryLogFiles,
  type LogEntry,
  type LogOrder,
  type LogSort,
} from "../../../lib/modules/admin/log-file";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseDate(value: string | null): Date | undefined {
  if (!value?.trim()) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function matchingOrgIds(db: Db, needle: string): Promise<string[]> {
  const pattern = new RegExp(escapeRegex(needle), "i");
  const docs = await db
    .collection(ORGANIZATIONS_COLLECTION)
    .find({ $or: [{ name: pattern }, { slug: pattern }] })
    .project({ _id: 1 })
    .limit(50)
    .toArray();
  return docs.map((doc) => doc._id.toString());
}

async function matchingUserIds(db: Db, needle: string): Promise<string[]> {
  const pattern = new RegExp(escapeRegex(needle), "i");
  const docs = await db
    .collection(AUTH_COLLECTIONS.users)
    .find({ email: pattern })
    .project({ _id: 1 })
    .limit(50)
    .toArray();
  return docs.map((doc) => doc._id.toString());
}

async function withNames(db: Db, entries: LogEntry[]): Promise<Array<LogEntry & { tenantName: string | null; userEmail: string | null }>> {
  const orgIds = [
    ...new Set(entries.map((entry) => entry.tenant).filter((id): id is string => Boolean(id && ObjectId.isValid(id)))),
  ];
  const orgs = orgIds.length
    ? await db
        .collection(ORGANIZATIONS_COLLECTION)
        .find({ _id: { $in: orgIds.map((id) => new ObjectId(id)) } })
        .project({ name: 1 })
        .toArray()
    : [];
  const names = new Map(orgs.map((org) => [org._id.toString(), typeof org.name === "string" ? org.name : ""]));
  const emails = await lookupUserEmailsById(
    db,
    entries.map((entry) => entry.user),
  );
  return entries.map((entry) => ({
    ...entry,
    tenantName: entry.tenant ? (names.get(entry.tenant) || null) : null,
    userEmail: entry.user ? (emails.get(entry.user) ?? null) : null,
  }));
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const url = new URL(request.url);
  const sortRaw = url.searchParams.get("sort") ?? "time";
  const sort: LogSort = LOG_SORTS.includes(sortRaw as LogSort) ? (sortRaw as LogSort) : "time";
  const order: LogOrder = url.searchParams.get("order") === "asc" ? "asc" : "desc";
  const limit = Number(url.searchParams.get("limit") ?? "50");
  const offset = Number(url.searchParams.get("offset") ?? "0");
  const tenant = url.searchParams.get("tenant")?.trim() || undefined;
  const user = url.searchParams.get("user")?.trim() || undefined;

  let tenantIds: string[] | undefined;
  let userIds: string[] | undefined;
  if (tenant) tenantIds = await matchingOrgIds(db, tenant);
  if (user) userIds = await matchingUserIds(db, user);

  const read = queryLogFiles({
    sources: logSourcesFromEnv(),
    tenant,
    tenantIds,
    user,
    userIds,
    action: url.searchParams.get("action")?.trim() || undefined,
    level: url.searchParams.get("level")?.trim() || undefined,
    service: url.searchParams.get("service")?.trim() || undefined,
    workflow: url.searchParams.get("workflow")?.trim() || undefined,
    requestId: url.searchParams.get("requestId")?.trim() || undefined,
    q: url.searchParams.get("q")?.trim() || undefined,
    from: parseDate(url.searchParams.get("from")),
    to: parseDate(url.searchParams.get("to")),
    sort,
    order,
    limit: Number.isFinite(limit) ? limit : 50,
    offset: Number.isFinite(offset) ? offset : 0,
  });

  const entries = await withNames(db, read.entries);
  return jsonResponse({
    entries,
    total: read.total,
    scannedLines: read.scannedLines,
    truncated: read.truncated,
    files: read.files,
    directories: read.directories,
    notice: logDirectoryNotice(read),
  });
}
