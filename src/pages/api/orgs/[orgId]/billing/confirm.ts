import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../lib/middleware";
import { isStripeConfigured } from "../../../../../lib/features/billing/workflows/accounts/stripe-client";
import { confirmWithStripe } from "../../../../../lib/features/billing/workflows/accounts/stripe-confirm";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Asks Stripe about purchases that are paid but not recorded yet. Body: `{ key }` for one purchase,
 * or `{}` for all recent ones. Returns `{ settled }`, how many were recorded now.
 */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "billing.manage");
  if (permCheck instanceof Response) return permCheck;

  if (!isStripeConfigured()) return jsonResponse({ settled: 0 });

  const body: unknown = await request.json().catch(() => null);
  const key = body && typeof body === "object" && "key" in body ? body.key : undefined;
  if (key !== undefined && (typeof key !== "string" || !key)) {
    return jsonResponse({ error: "key must be text", code: "INVALID_BODY" }, 400);
  }

  try {
    return jsonResponse({ settled: await confirmWithStripe(db, orgId, key) });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
