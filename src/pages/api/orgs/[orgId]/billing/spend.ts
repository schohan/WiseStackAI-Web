import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  CreditSpendQueryError,
  CreditSpendService,
  parseCreditSpendQuery,
} from "../../../../../lib/features/spend/workflows/reporting/credit-spend.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * GET /api/orgs/:orgId/billing/spend
 * Credit spend grouped by activity, team, project, run, and model.
 * Query: from, to, teamId, projectId, reason.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "billing.view");
  if (permCheck instanceof Response) return permCheck;

  try {
    const query = parseCreditSpendQuery(new URL(request.url));
    const summary = await new CreditSpendService(db, orgId).summarize(query);
    return jsonResponse(summary);
  } catch (err) {
    if (err instanceof CreditSpendQueryError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
