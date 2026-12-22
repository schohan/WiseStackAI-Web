/**
 * GET /api/admin/spend/providers
 * Superadmin totals of what upstream providers charged WiseStack.
 */
import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import {
  parseProviderCostQuery,
  ProviderCostQueryError,
  ProviderCostService,
} from "../../../../lib/features/spend/workflows/provider-cost/provider-cost.service";
import { logger } from "../../../../lib/shared/logger";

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
    const query = parseProviderCostQuery(new URL(request.url));
    const summary = await new ProviderCostService(db).summarize(query);
    return jsonResponse(summary);
  } catch (err) {
    if (err instanceof ProviderCostQueryError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
