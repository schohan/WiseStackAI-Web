import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  getAvailablePlans,
  getPriceIdForPlan,
  isStripeConfigured,
  type AvailablePlan,
} from "../../../../../lib/features/billing/workflows/accounts/stripe";
import { formatTierLimit } from "../../../../../lib/features/billing/workflows/accounts/plan-tiers";
import { BillingRepository } from "../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import type { OrganizationPlan } from "../../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export interface PlanOption extends AvailablePlan {
  /** True when this plan is the org's current plan. */
  current: boolean;
  /** Stored project cap for this tier (-1 = unlimited). */
  maxProjects: number;
  maxProjectsLabel: string;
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

    const currentPlan: OrganizationPlan = account.plan;
    const available = getAvailablePlans();
    const plans: PlanOption[] = available.map((p) => ({
      ...p,
      current: p.plan === currentPlan,
      maxProjects: p.limits.maxProjects,
      maxProjectsLabel: formatTierLimit(p.limits.maxProjects),
    }));

    const stripeCheckoutAvailable =
      isStripeConfigured() &&
      (Boolean(getPriceIdForPlan("team")) ||
        Boolean(getPriceIdForPlan("platform")));

    return jsonResponse({
      plans,
      currentPlan,
      storedLimits: account.limits,
      stripeCheckoutAvailable,
    });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
