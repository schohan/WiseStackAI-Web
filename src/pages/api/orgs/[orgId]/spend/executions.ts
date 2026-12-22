import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  CreditSpendQueryError,
  CreditSpendService,
  parseCreditSpendExecutionQuery,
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
 * GET /api/orgs/:orgId/spend/executions
 * Paginated credit lines. Members see their own lines. billing.view sees the org,
 * or one member when createdBy is set.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const view = await requirePermission(db, session.user.id, orgId, "billing.view");
  const canViewOrg = !(view instanceof Response);
  if (!canViewOrg && view.status !== 403) return view;

  try {
    const query = parseCreditSpendExecutionQuery(new URL(request.url));
    if (!canViewOrg) {
      if (!ObjectId.isValid(session.user.id)) {
        return jsonResponse({ error: "Invalid user", code: "VALIDATION_ERROR" }, 400);
      }
      query.createdBy = new ObjectId(session.user.id);
    }
    const page = await new CreditSpendService(db, orgId).listExecutions(query);
    return jsonResponse(page);
  } catch (err) {
    if (err instanceof CreditSpendQueryError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
