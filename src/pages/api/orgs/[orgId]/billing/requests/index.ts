/**
 * POST /api/orgs/[orgId]/billing/requests
 * A member asks for more credits: `{scope: person | project | balance, projectId?, amount, reason?}`.
 * Organization admins read open requests with the limits (`GET billing/limits`).
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAnyPermission, requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { SPENDING_PERMISSIONS } from "../../../../../../lib/features/billing/workflows/accounts/credit-limits";
import { CreditRequestError, requestCredits } from "../../../../../../lib/features/billing/workflows/accounts/credit-requests";
import { requireProjectAccess } from "../../../../../../lib/modules/projects/project-access";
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
  const allowed = await requireAnyPermission(db, session.user.id, orgId, [...SPENDING_PERMISSIONS]);
  if (allowed instanceof Response) return allowed;
  if (!((await requirePermission(db, session.user.id, orgId, "billing.manage")) instanceof Response)) {
    return json({ error: "You can add credits and change limits yourself.", code: "VALIDATION_ERROR" }, 400);
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  let projectId: ObjectId | null = null;
  if (body.scope === "project") {
    const project = await requireProjectAccess(db, orgId, session.user.id, body.projectId);
    if (project instanceof Response) return project;
    projectId = project._id;
  }
  try {
    await requestCredits(
      db,
      orgId,
      { scope: body.scope, projectId, amount: body.amount, reason: body.reason },
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
    );
    return json({ status: "open" }, 201);
  } catch (err) {
    if (err instanceof CreditRequestError) {
      return json({ error: err.message, code: err.code }, err.code === "VALIDATION_ERROR" ? 400 : 409);
    }
    logger.error({ err }, "request failed");
    return json({ error: "Could not send the request", code: "INTERNAL_ERROR" }, 500);
  }
}
