/**
 * GET /api/admin/billing/spend
 * Superadmin ranking of organizations by net credits spent.
 * Query: from, to.
 */
import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import {
  CreditSpendQueryError,
  CreditSpendService,
  parseCreditSpendQuery,
} from "../../../../lib/features/spend/workflows/reporting/credit-spend.service";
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
    const query = parseCreditSpendQuery(new URL(request.url));
    const organizations = await CreditSpendService.rankOrganizations(db, query);
    return jsonResponse({ organizations });
  } catch (err) {
    if (err instanceof CreditSpendQueryError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
