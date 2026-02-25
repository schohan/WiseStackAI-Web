/**
 * GET /api/orgs/[orgId]/billing/credit-packs
 * Task 4.5 — Purchase or top-up evaluation credits (Flow 2.3).
 * Returns available credit packs and whether the org is allowed to purchase (paid plan + Stripe configured).
 */
import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  getCreditPacks,
  isStripeConfigured,
} from "../../../../../lib/modules/billing/stripe";
import type { OrganizationPlan } from "../../../../../lib/modules/organization/organization.schema";
import { BillingRepository } from "../../../../../lib/modules/billing/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../lib/modules/billing/billing.schema";

export const prerender = false;

const PAID_PLANS: OrganizationPlan[] = ["team", "platform"];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "billing.view",
  );
  if (permCheck instanceof Response) return permCheck;

  try {
    const repo = new BillingRepository(db, orgId);
    const account = await repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(orgId.toString());
    }

    const creditPacks = getCreditPacks();
    const allowed =
      isStripeConfigured() && PAID_PLANS.includes(account.plan);

    return jsonResponse({
      creditPacks,
      allowed,
    });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
