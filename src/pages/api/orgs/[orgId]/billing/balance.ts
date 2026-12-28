import { requireProjectAccess } from "../../../../../lib/modules/projects/project-access";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAnyPermission, requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { spendableCredits, SPENDING_PERMISSIONS } from "../../../../../lib/features/billing/workflows/accounts/credit-limits";
import { requestedScopes } from "../../../../../lib/features/billing/workflows/accounts/credit-requests";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * GET /api/orgs/:orgId/billing/balance?projectId=
 * Credits left, how low that is and the caller's own monthly limit, for every member: they all spend
 * from it. With a project, its limit too. Anything else about billing needs `billing.view`.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requireAnyPermission(db, session.user.id, orgId, ["project.read", "billing.view"]);
  if (permCheck instanceof Response) return permCheck;
  try {
    // A project the caller can't open is left out, and so is its limit.
    const project = await requireProjectAccess(db, orgId, session.user.id, new URL(request.url).searchParams.get("projectId"));
    const userId = new ObjectId(session.user.id);
    const projectId = project instanceof Response ? null : project._id;
    const [credits, requested, manage, spend] = await Promise.all([
      spendableCredits(db, orgId, { userId, projectId }),
      requestedScopes(db, orgId, userId, projectId),
      requirePermission(db, session.user.id, orgId, "billing.manage"),
      requireAnyPermission(db, session.user.id, orgId, [...SPENDING_PERMISSIONS]),
    ]);
    const canManage = !(manage instanceof Response);
    return json({ ...credits, canManage, canRequest: !canManage && !(spend instanceof Response), requested });
  } catch (err) {
    logger.error({ err }, "request failed");
    return json({ error: "Could not load credits", code: "INTERNAL_ERROR" }, 500);
  }
}
