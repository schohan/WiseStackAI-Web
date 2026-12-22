import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import {
  updateSubscriptionToPlan,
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

/**
 * Upgrade to a higher paid plan (e.g. Team → Platform).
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

    const commerceEventKey = `stripe:plan:${account.stripeSubscriptionId}:${targetPlan}:${crypto.randomUUID()}`;
    await updateSubscriptionToPlan(account.stripeSubscriptionId, priceId, {
      commerceEventKey,
      actorUserId: actorId.toString(),
      plan: targetPlan,
    });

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
        after: { plan: targetPlan },
        headers: request.headers,
      }),
    );

    return jsonResponse(
      {
        message:
          "Plan change requested. Your subscription will be updated; proration may apply.",
      },
      200,
    );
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
