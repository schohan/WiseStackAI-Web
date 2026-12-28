import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  logAudit,
  parseObjectId,
} from "../../../../../../lib/middleware";
import {
  reactivateSubscription,
} from "../../../../../../lib/features/billing/workflows/accounts/stripe";
import { isStripeConfigured } from "../../../../../../lib/features/billing/workflows/accounts/stripe-client";
import { BillingRepository } from "../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { createAuditEntry } from "../../../../../../lib/modules/audit/audit.helper";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Drop a planned cancellation or move to a lower plan, so the subscription renews as it is. */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "billing.manage",
  );
  if (permCheck instanceof Response) return permCheck;

  if (!isStripeConfigured()) {
    return jsonResponse(
      { error: "Billing is not configured", code: "STRIPE_NOT_CONFIGURED" },
      503,
    );
  }

  try {
    const repo = new BillingRepository(db, orgId);
    const account = await repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(orgId.toString());
    }

    if (!account.stripeSubscriptionId) {
      return jsonResponse(
        {
          error: "No active subscription.",
          code: "NO_SUBSCRIPTION",
        },
        400,
      );
    }

    await reactivateSubscription(account.stripeSubscriptionId);
    await repo.updateStripeFields({ cancelAtPeriodEnd: false, scheduledPlan: null });

    const actorId = parseObjectId(session.user.id, "userId");
    if (actorId instanceof Response) return actorId;
    await logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: actorId, type: "user" },
        action: "billing.tier_change",
        resourceType: "billingAccount",
        resourceId: account._id,
        before: {
          cancelAtPeriodEnd: account.cancelAtPeriodEnd,
          scheduledPlan: account.scheduledPlan ?? null,
        },
        after: { cancelAtPeriodEnd: false, scheduledPlan: null },
        headers: request.headers,
      }),
    );

    return jsonResponse({
      message: "Subscription will renew at the end of the current period.",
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
      { error: "Failed to reactivate subscription", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
