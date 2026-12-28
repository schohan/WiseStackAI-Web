import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import {
  scheduleDowngrade,
  upgradeSubscription,
  isUpgrade,
} from "../../../../../../lib/features/billing/workflows/accounts/stripe";
import { getPaidPlan } from "../../../../../../lib/features/billing/workflows/accounts/catalog";
import { getStripePriceId } from "../../../../../../lib/features/billing/workflows/accounts/stripe-catalog";
import { isStripeConfigured, sellingPausedResponse } from "../../../../../../lib/features/billing/workflows/accounts/stripe-client";
import { BillingRepository } from "../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingService } from "../../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { logAudit, parseObjectId } from "../../../../../../lib/middleware";
import { createAuditEntry } from "../../../../../../lib/modules/audit/audit.helper";
import { normalizeOrganizationPlan } from "../../../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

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

const ALREADY_ON_PLAN = { status: "already_on_plan", message: "You are already on this plan." };

/**
 * Move to another paid plan. A higher one charges the full new price now and restarts the billing
 * month, and starts only once that payment succeeds. A lower one starts at the next renewal.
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

  const target = getPaidPlan(normalizeOrganizationPlan(String(body.plan ?? "")));
  if (!target) {
    return jsonResponse(
      { error: "plan must be one of: starter, growth", code: "INVALID_PLAN" },
      400,
    );
  }
  const targetPlan = target.plan;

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

    const actorId = parseObjectId(session.user.id, "userId");
    if (actorId instanceof Response) return actorId;
    const audit = (after: Record<string, unknown>) =>
      logAudit(
        db,
        createAuditEntry({
          organizationId: orgId,
          actor: { userId: actorId, type: "user" },
          action: "billing.tier_change",
          resourceType: "billingAccount",
          resourceId: account._id,
          before: { plan: account.plan },
          after,
          headers: request.headers,
        }),
      );

    if (!isUpgrade(account.plan, targetPlan)) {
      const change = await scheduleDowngrade({
        subscriptionId: account.stripeSubscriptionId,
        newPriceId: await getStripePriceId(target),
        plan: targetPlan,
      });
      if (change.status === "blocked") return jsonResponse(BLOCKED[change.reason], 409);
      if (change.status === "already_on_plan") return jsonResponse(ALREADY_ON_PLAN);
      await repo.updateStripeFields({ scheduledPlan: targetPlan });
      await audit({ plan: account.plan, scheduledPlan: targetPlan });
      return jsonResponse({
        status: change.status,
        effectiveAt: change.effectiveAt,
        message: "Your plan changes at the next renewal. Until then nothing changes.",
      });
    }

    // Moving down, above, takes no payment, so it stays open.
    const paused = sellingPausedResponse();
    if (paused) return paused;
    const { result, commerceEventKey } = await upgradeSubscription({
      subscriptionId: account.stripeSubscriptionId,
      newPriceId: await getStripePriceId(target),
      plan: targetPlan,
      actorUserId: actorId.toString(),
    });
    if (result.status === "blocked") {
      return jsonResponse(BLOCKED[result.reason], 409);
    }
    if (result.status === "already_on_plan") {
      return jsonResponse(ALREADY_ON_PLAN);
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

    await repo.updateStripeFields({ scheduledPlan: null });
    await audit({ plan: targetPlan, status: result.status });

    if (result.status === "payment_required") {
      return jsonResponse({
        status: result.status,
        paymentUrl: result.paymentUrl,
        message: "The payment didn't go through. Pay the invoice to finish the upgrade.",
      });
    }
    return jsonResponse({
      status: result.status,
      purchaseKey: commerceEventKey,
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
