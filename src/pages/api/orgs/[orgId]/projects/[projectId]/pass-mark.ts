import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { getSuperadminUserIds, requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { requireProjectAccess } from "../../../../../../lib/modules/projects/project-access";
import { canAdministerProject } from "../../../../../../lib/modules/projects/project-owner";
import { getOrgPassMark, getPassMarkLevels, setProjectPassMark } from "../../../../../../lib/modules/projects/project-pass-mark";
import type { ProjectDocument } from "../../../../../../lib/modules/projects/project.schema";
import { isPassMark, PASS_MARK_RULE } from "../../../../../../lib/pass-mark";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** The project, when this person may use `permission` on it, and whether they may change its pass mark. */
async function open({ params, request }: APIContext, permission: "project.read" | "project.update") {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const allowed = await requirePermission(db, session.user.id, orgId, permission);
  if (allowed instanceof Response) return allowed;
  const project: ProjectDocument | Response = await requireProjectAccess(db, orgId, session.user.id, params.projectId);
  if (project instanceof Response) return project;
  const userId = new ObjectId(session.user.id);
  const canManage = (await canAdministerProject(db, orgId, project, userId)) || (await getSuperadminUserIds(db)).some((id) => id.equals(userId));
  return { db, orgId, project, userId, canManage };
}

/** The project's pass mark and the one it falls back to: `{ project, organization, canManage }`. */
export async function GET(context: APIContext): Promise<Response> {
  const opened = await open(context, "project.read");
  if (opened instanceof Response) return opened;
  const { db, orgId, project, canManage } = opened;
  return json({ ...(await getPassMarkLevels(db, orgId, project._id)), canManage });
}

/** Body: `{ percent }`, or null to follow the organization. For the owner, and org or team admins. */
export async function PUT(context: APIContext): Promise<Response> {
  const opened = await open(context, "project.update");
  if (opened instanceof Response) return opened;
  const { db, orgId, project, userId, canManage } = opened;
  if (!canManage) return json({ error: "Only the project's owner or an admin can change its pass mark.", code: "FORBIDDEN" }, 403);

  const body = (await context.request.json().catch(() => null)) as { percent?: unknown } | null;
  const percent = body?.percent;
  if (percent !== null && !isPassMark(percent)) return json({ error: PASS_MARK_RULE, code: "VALIDATION_ERROR" }, 400);
  await setProjectPassMark(db, project, percent, { actorId: userId, headers: context.request.headers });
  return json({ project: percent, organization: await getOrgPassMark(db, orgId), canManage });
}
