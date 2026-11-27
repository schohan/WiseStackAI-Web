import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { getExecutionPlaneJobs } from "../../../../../lib/modules/admin/ops.service";

export const prerender = false;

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

  try {
    const data = await getExecutionPlaneJobs();
    return jsonResponse(data);
  } catch {
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
