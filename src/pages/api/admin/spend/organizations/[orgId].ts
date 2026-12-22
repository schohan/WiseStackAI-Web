/**
 * GET /api/admin/spend/organizations/:orgId
 * Superadmin credit spend report for one organization.
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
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

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { orgId } = params;
  if (!orgId || !ObjectId.isValid(orgId)) {
    return jsonResponse({ error: "Invalid organization ID", code: "INVALID_ORG_ID" }, 400);
  }

  try {
    const query = parseCreditSpendQuery(new URL(request.url));
    const summary = await new CreditSpendService(db, new ObjectId(orgId)).summarize(query);
    return jsonResponse(summary);
  } catch (err) {
    if (err instanceof CreditSpendQueryError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
