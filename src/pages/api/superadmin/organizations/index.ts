import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { listOrganizations } from "../../../../lib/modules/admin/admin.service";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * GET /api/superadmin/organizations
 * List all organizations (for assume-org dropdown). Superadmin only.
 */
export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const url = new URL(request.url);
  const limit = Math.min(parseInt(url.searchParams.get("limit") ?? "100", 10), 200);

  try {
    const result = await listOrganizations(db, { limit, offset: 0 });
    const organizations = result.organizations.map((o) => ({
      id: o._id.toString(),
      name: o.name,
      slug: o.slug,
    }));
    return jsonResponse({ organizations });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
