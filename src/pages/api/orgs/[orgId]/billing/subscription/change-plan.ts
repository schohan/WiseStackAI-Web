import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import {
  upgradeSubscription,
  getPriceIdForPlan,
  isUpgrade,
  isStripeConfigured,
} from "../../../../../../lib/features/billing/workflows/accounts/stripe";
import { BillingRepository } from "../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingService } from "../../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { logAudit, parseObjectId } from "../../../../../../lib/middleware";
import { createAuditEntry } from "../../../../../../lib/modules/audit/audit.helper";
import { normalizeOrganizationPlan } from "../../../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

const VALID_UPGRADE_PLANS = ["starter", "growth", "business", "team", "platform"];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const BLOCKED = {
  payment_overdue: {
    error: "The last payment is overdue. Update your card before changing plan.",
    code: "PAYMENT_OVERDUE",
  },
  cancel_scheduled: {
    error: "This plan is set to cancel. Reactivate it before changing plan.",
    code: "CANCEL_SCHEDULED",
  },
  not_active: {
    error: "This subscription isn't active yet.",
    code: "SUBSCRIPTION_NOT_ACTIVE",
  },
} as const;

/**
 * Upgrade to a higher paid plan (e.g. Starter → Growth). Charges the full new price now and
 * restarts the billing month; the plan changes only once that payment succeeds.
 * Use checkout session for free → paid; use this endpoint when org already has a subscription.
 */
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

  let body: { plan?: string };
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const plan = normalizeOrganizationPlan(String(body.plan ?? ""));
  if (
    !body.plan ||
    !VALID_UPGRADE_PLANS.includes(String(body.plan))
  ) {
    return jsonResponse(
      {
        error: "plan must be one of: starter, growth, business",
        code: "INVALID_PLAN",
      },
      400,
    );
  }

  const targetPlan = plan;
  const priceId = getPriceIdForPlan(targetPlan);
  if (!priceId) {
    return jsonResponse(
      {
        error: "Selected plan is not configured for self-serve upgrade",
        code: "PLAN_NOT_AVAILABLE",
      },
      400,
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
          error:
            "No active subscription. Use checkout to subscribe to a plan.",
          code: "NO_SUBSCRIPTION",
        },
        400,
      );
    }

    if (!isUpgrade(account.plan, targetPlan)) {
      return jsonResponse(
        {
          error:
            "Use cancel endpoint to downgrade. This endpoint is for upgrades only.",
          code: "NOT_AN_UPGRADE",
        },
        400,
      );
    }

    const actorId = parseObjectId(session.user.id, "userId");
    if (actorId instanceof Response) return actorId;

    const { result, commerceEventKey } = await upgradeSubscription({
      subscriptionId: account.stripeSubscriptionId,
      newPriceId: priceId,
      plan: targetPlan,
      actorUserId: actorId.toString(),
    });
    if (result.status === "blocked") {
      return jsonResponse(BLOCKED[result.reason], 409);
    }
    if (result.status === "already_on_plan") {
      return jsonResponse({ status: result.status, message: "You are already on this plan." });
    }

    await new BillingService(db, orgId).recordCommerceEvent({
      kind: "plan_change",
      source: "stripe",
      paymentStatus: "pending",
      creditsAdded: 0,
      planFrom: account.plan,
      planTo: targetPlan,
      actorUserId: actorId,
      idempotencyKey: commerceEventKey,
      referenceId: account.stripeSubscriptionId,
      note: "Plan change requested",
    });

    await logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: actorId, type: "user" },
        action: "billing.tier_change",
        resourceType: "billingAccount",
        resourceId: account._id,
        before: { plan: account.plan },
        after: { plan: targetPlan, status: result.status },
        headers: request.headers,
      }),
    );

    if (result.status === "payment_required") {
      return jsonResponse({
        status: result.status,
        paymentUrl: result.paymentUrl,
        message: "The payment didn't go through. Pay the invoice to finish the upgrade.",
      });
    }
    return jsonResponse({
      status: result.status,
      message:
        "Plan upgraded. You paid the full monthly price and your billing date is now today. Credits arrive shortly.",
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
      { error: "Failed to update subscription", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
