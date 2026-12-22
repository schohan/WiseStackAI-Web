import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { requireProjectAccess } from "../../../../../../lib/modules/projects/project-access";
import { projectActivity, projectContents } from "../../../../../../lib/modules/projects/project-activity";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** What archiving would pause, and what stands in the way of deleting the project or would be lost with it. */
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
    const [activity, contents] = await Promise.all([
      projectActivity(db, orgId, project._id),
      projectContents(db, orgId, project._id),
    ]);
    return jsonResponse({ activity, contents });
  } catch (err) {
    logger.error({ err }, "[projects/activity] request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
