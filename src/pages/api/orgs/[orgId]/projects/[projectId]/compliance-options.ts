import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { requireProjectAccess } from "../../../../../../lib/modules/projects/project-access";
import { complianceOptions } from "../../../../../../lib/modules/projects/project-model-filter";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** Registry facts behind the Compliance settings: how many models meet a requirement, and which in use would not. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "project.read");
  if (permCheck instanceof Response) return permCheck;
  const project = await requireProjectAccess(db, orgId, session.user.id, params.projectId);
  if (project instanceof Response) return project;
  try {
    return jsonResponse(await complianceOptions(db, orgId, project._id));
  } catch (err) {
    logger.error({ err }, "[projects/compliance-options] request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
