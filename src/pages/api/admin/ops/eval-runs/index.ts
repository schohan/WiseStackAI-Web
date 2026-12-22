import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { listEvalRunsForAdmin } from "../../../../../lib/modules/admin/ops.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 200;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const url = new URL(request.url);
  const organizationIdParam = url.searchParams.get("organizationId");
  const organizationId =
    organizationIdParam && ObjectId.isValid(organizationIdParam)
      ? new ObjectId(organizationIdParam)
      : undefined;
  const status = url.searchParams.get("status") ?? undefined;
  const search = url.searchParams.get("search") ?? undefined;
  const limit = Math.min(
    Math.max(1, parseInt(url.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
    MAX_LIMIT,
  );
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);

  try {
    const { runs, total } = await listEvalRunsForAdmin(db, {
      limit,
      offset,
      organizationId,
      status,
      search,
    });
    return jsonResponse({ runs, total });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
