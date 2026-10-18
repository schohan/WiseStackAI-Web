import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { parseAdminDateBound } from "../../../../../lib/admin/admin-date-range";
import { listRegistryRefreshJobsForAdmin } from "../../../../../lib/modules/admin/ops.service";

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
  const status = url.searchParams.get("status") ?? undefined;
  const createdFrom = parseAdminDateBound(url.searchParams.get("createdFrom"), "start");
  const createdTo = parseAdminDateBound(url.searchParams.get("createdTo"), "end");
  const limit = Math.min(
    Math.max(1, parseInt(url.searchParams.get("limit") ?? String(DEFAULT_LIMIT), 10) || DEFAULT_LIMIT),
    MAX_LIMIT,
  );
  const offset = Math.max(0, parseInt(url.searchParams.get("offset") ?? "0", 10) || 0);

  try {
    const { jobs, total } = await listRegistryRefreshJobsForAdmin(db, {
      limit,
      offset,
      status,
      createdFrom,
      createdTo,
    });
    return jsonResponse({ jobs, total });
  } catch {
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  return jsonResponse(
    {
      error: "Create a scheduled job under Jobs and use Run now.",
      code: "GONE",
    },
    410,
  );
}
