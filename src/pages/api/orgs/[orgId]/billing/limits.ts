/**
 * GET and PUT /api/orgs/[orgId]/billing/limits
 * Monthly credit limits by role, project and person, for organization admins. PUT saves one and
 * returns them all; leave `monthlyCredits` out to take a limit away.
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import {
  CreditLimitInputError,
  getCreditLimits,
  saveCreditLimit,
} from "../../../../../lib/features/billing/workflows/accounts/credit-limit-settings";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function authorize(params: APIContext["params"], request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const allowed = await requirePermission(db, session.user.id, orgId, "billing.manage");
  if (allowed instanceof Response) return allowed;
  return { db, orgId, actorId: new ObjectId(session.user.id) };
}

function failure(err: unknown): Response {
  if (err instanceof CreditLimitInputError) return json({ error: err.message, code: "VALIDATION_ERROR" }, 400);
  logger.error({ err }, "request failed");
  return json({ error: "Could not load or save credit limits", code: "INTERNAL_ERROR" }, 500);
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const auth = await authorize(params, request);
  if (auth instanceof Response) return auth;
  try {
    return json(await getCreditLimits(auth.db, auth.orgId));
  } catch (err) {
    return failure(err);
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const auth = await authorize(params, request);
  if (auth instanceof Response) return auth;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  try {
    await saveCreditLimit(auth.db, auth.orgId, body, { headers: request.headers, actorId: auth.actorId });
    return json(await getCreditLimits(auth.db, auth.orgId));
  } catch (err) {
    return failure(err);
  }
}
