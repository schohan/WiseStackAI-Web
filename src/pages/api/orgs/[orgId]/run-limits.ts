import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../lib/middleware";
import {
  getOrgRunLimits,
  getPlatformRunLimits,
  RunLimitError,
  saveOrgRunLimits,
} from "../../../../lib/modules/run-limits/run-limits";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function authorize({ params, request }: APIContext, permission: "benchmark.read" | "org.manage") {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const denied = await requirePermission(db, session.user.id, orgId, permission);
  return denied instanceof Response ? denied : { db, orgId, actorId: new ObjectId(session.user.id) };
}

/** The organization's own limits (null follows the platform) and the platform's. */
export async function GET(context: APIContext): Promise<Response> {
  const auth = await authorize(context, "benchmark.read");
  if (auth instanceof Response) return auth;
  const [limits, platform] = await Promise.all([getOrgRunLimits(auth.db, auth.orgId), getPlatformRunLimits(auth.db)]);
  return json({ limits, platform });
}

/** Body: { comparisonWatch, benchmark }, each a run frequency or null. Needs org.manage. */
export async function PUT(context: APIContext): Promise<Response> {
  const auth = await authorize(context, "org.manage");
  if (auth instanceof Response) return auth;
  const body = (await context.request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  try {
    const limits = await saveOrgRunLimits(auth.db, auth.orgId, body, {
      actorId: auth.actorId,
      headers: context.request.headers,
    });
    return json({ limits, platform: await getPlatformRunLimits(auth.db) });
  } catch (err) {
    if (err instanceof RunLimitError) return json({ error: err.message, code: err.code }, 400);
    throw err;
  }
}
