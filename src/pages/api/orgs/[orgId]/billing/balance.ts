import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAnyPermission, requireAuth, resolveTenantContext } from "../../../../../lib/middleware";
import { BillingRepository } from "../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { creditLevel } from "../../../../../lib/features/billing/workflows/accounts/credit-level";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

/**
 * GET /api/orgs/:orgId/billing/balance
 * Credits left and how low that is, for every member: they all spend from it. Anything else about
 * billing needs `billing.view`.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requireAnyPermission(db, session.user.id, orgId, ["project.read", "billing.view"]);
  if (permCheck instanceof Response) return permCheck;
  try {
    const account = await new BillingRepository(db, orgId).findByOrg();
    const balance = account?.creditBalance ?? 0;
    return json({ balance, level: creditLevel(balance, account?.plan ?? "free") });
  } catch (err) {
    logger.error({ err }, "request failed");
    return json({ error: "Could not load credits", code: "INTERNAL_ERROR" }, 500);
  }
}
