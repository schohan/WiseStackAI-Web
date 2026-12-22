import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { logFilesOldestFirst } from "../../../../lib/modules/admin/log-file";
import { namesFor } from "../../../../lib/modules/admin/log-people";
import { readRequest } from "../../../../lib/modules/admin/log-search";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Every log line of one request (or job) and the jobs it started, in order. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  try {
    const found = await readRequest(logFilesOldestFirst().files, params.requestId!);
    if (!found) {
      return jsonResponse({ error: "The log files have nothing under that ID. They may have rotated past it.", code: "NOT_FOUND" }, 404);
    }
    return jsonResponse({ ...found, names: await namesFor(db, [found.request]) });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
