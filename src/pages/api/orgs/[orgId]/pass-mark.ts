import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../lib/middleware";
import { getOrgPassMark, setOrgPassMark } from "../../../../lib/modules/projects/project-pass-mark";
import { isPassMark, PASS_MARK_RULE } from "../../../../lib/pass-mark";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** The organization's pass mark: `{ organization, canManage }`, null while it follows the default. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const read = await requirePermission(db, session.user.id, orgId, "benchmark.read");
  if (read instanceof Response) return read;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  return json({ organization: await getOrgPassMark(db, orgId), canManage: !(manage instanceof Response) });
}

/** Body: `{ percent }`, or null to follow the default again. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  if (manage instanceof Response) return manage;

  const body = (await request.json().catch(() => null)) as { percent?: unknown } | null;
  const percent = body?.percent;
  if (percent !== null && !isPassMark(percent)) return json({ error: PASS_MARK_RULE, code: "VALIDATION_ERROR" }, 400);
  await setOrgPassMark(db, orgId, percent, { actorId: new ObjectId(session.user.id), headers: request.headers });
  return json({ organization: percent, canManage: true });
}
