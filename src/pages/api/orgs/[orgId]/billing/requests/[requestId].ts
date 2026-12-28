/**
 * POST /api/orgs/[orgId]/billing/requests/[requestId]
 * An organization admin answers a credit request: `{decision: approve | decline | done, credits?, note?}`.
 * Returns the limits and the requests still open.
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { parseObjectId, requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { CreditRequestError, decideCreditRequest } from "../../../../../../lib/features/billing/workflows/accounts/credit-requests";
import { getCreditLimits } from "../../../../../../lib/features/billing/workflows/accounts/credit-limit-settings";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const allowed = await requirePermission(db, session.user.id, orgId, "billing.manage");
  if (allowed instanceof Response) return allowed;
  const requestId = parseObjectId(params.requestId, "requestId");
  if (requestId instanceof Response) return requestId;

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  try {
    await decideCreditRequest(db, orgId, requestId, body, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return json(await getCreditLimits(db, orgId));
  } catch (err) {
    if (err instanceof CreditRequestError) {
      return json({ error: err.message, code: err.code }, err.code === "VALIDATION_ERROR" ? 400 : 409);
    }
    logger.error({ err }, "request failed");
    return json({ error: "Could not save the answer", code: "INTERNAL_ERROR" }, 500);
  }
}
