import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { logDirectoryNotice, logFilesOldestFirst } from "../../../../lib/modules/admin/log-file";
import { findLogOrgs, findLogUsers, memberIdsOf, namesFor } from "../../../../lib/modules/admin/log-people";
import { searchLines, searchRequests, type LogSearch } from "../../../../lib/modules/admin/log-search";
import { isRequestType } from "../../../../lib/modules/admin/request-type";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Searches the log files. `view=requests` (default) answers one row per request, `view=lines` every
 * line. Filters: org, user, requestId, type, changes=1, outcome, q, from, to; sort, order, limit, offset.
 */
export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { searchParams } = new URL(request.url);
  const text = (key: string) => searchParams.get(key)?.trim().slice(0, 200) || undefined;
  const number = (key: string, fallback: number) => {
    const value = Number.parseInt(searchParams.get(key) ?? "", 10);
    return Number.isNaN(value) ? fallback : value;
  };
  const time = (key: string) => {
    const value = Date.parse(searchParams.get(key) ?? "");
    return Number.isNaN(value) ? undefined : value;
  };
  const org = text("org");
  const user = text("user");
  const type = text("type");
  const outcome = text("outcome");

  try {
    const { files } = logFilesOldestFirst();
    const [orgs, users] = await Promise.all([org ? findLogOrgs(db, org) : null, user ? findLogUsers(db, user) : null]);
    const search: LogSearch = {
      files,
      orgIds: orgs?.map(({ id }) => id),
      memberIds: orgs ? await memberIdsOf(db, orgs.map(({ id }) => id)) : undefined,
      userIds: users?.map(({ id }) => id),
      requestId: text("requestId"),
      type: isRequestType(type) ? type : undefined,
      changesOnly: searchParams.get("changes") === "1",
      outcome: outcome === "problems" || outcome === "error" ? outcome : undefined,
      q: text("q"),
      from: time("from"),
      to: time("to"),
      sort: text("sort") === "duration" ? "duration" : "time",
      order: text("order") === "asc" ? "asc" : "desc",
      limit: Math.min(Math.max(number("limit", 50), 1), 200),
      offset: Math.max(number("offset", 0), 0),
    };
    const result = searchParams.get("view") === "lines" ? await searchLines(search) : await searchRequests(search);
    const rows = "entries" in result ? result.entries : result.requests;
    return jsonResponse({
      ...result,
      names: await namesFor(db, rows),
      // Which customers the text matched, so a wrong or too wide match is seen.
      matched: { orgs: orgs?.map(({ name }) => name) ?? null, users: users?.map(({ name }) => name) ?? null },
      notice: logDirectoryNotice(files),
    });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
