import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../lib/middleware";
import { getPlatformRunLimits, RunLimitError, savePlatformRunLimits } from "../../../lib/modules/run-limits/run-limits";
import { DEFAULT_PLATFORM_LIMITS } from "../../../lib/run-frequency";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function authorize(request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const denied = await requireSuperadmin(db, session.user.id);
  return denied instanceof Response ? denied : { db, actorId: new ObjectId(session.user.id) };
}

/** The platform's run limits, and what they are when nobody has changed them. */
export async function GET({ request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  return json({ limits: await getPlatformRunLimits(auth.db), defaults: DEFAULT_PLATFORM_LIMITS });
}

/** Body: { comparisonWatch, benchmark }, each a run frequency. */
export async function PUT({ request }: APIContext): Promise<Response> {
  const auth = await authorize(request);
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  try {
    return json({ limits: await savePlatformRunLimits(auth.db, body, { actorId: auth.actorId, headers: request.headers }) });
  } catch (err) {
    if (err instanceof RunLimitError) return json({ error: err.message, code: err.code }, 400);
    throw err;
  }
}
