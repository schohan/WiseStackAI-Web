import { requireProjectAccess } from "../../../../../lib/modules/projects/project-access";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { generationAllowance } from "../../../../../lib/modules/ai-defaults/ai-defaults";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * What drafting and generation may spend right now, for anyone who can create datasets: the
 * balance and the most one generation can use under the org's limits. No billing detail beyond that.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "dataset.create");
  if (permCheck instanceof Response) return permCheck;
  // A project the caller can't open is left out, and so is its limit.
  const project = await requireProjectAccess(db, orgId, session.user.id, new URL(request.url).searchParams.get("projectId"));
  try {
    return json(await generationAllowance(db, orgId, { userId: new ObjectId(session.user.id), projectId: project instanceof Response ? null : project._id }));
  } catch (err) {
    logger.error({ err }, "request failed");
    return json({ error: "Could not load credits", code: "INTERNAL_ERROR" }, 500);
  }
}
