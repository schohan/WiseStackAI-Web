import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  logAudit,
  parseUserId,
} from "../../../../../../../lib/middleware";
import {
  addDriftAddOnToSubscription,
  isDriftAddOnAvailable,
  isStripeConfigured,
} from "../../../../../../../lib/modules/billing/stripe";
import { BillingRepository } from "../../../../../../../lib/modules/billing/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../../../lib/modules/billing/billing.schema";
import { createAuditEntry } from "../../../../../../../lib/modules/audit/audit.helper";
import type { OrganizationPlan } from "../../../../../../../lib/modules/organization/organization.schema";

export const prerender = false;

const PAID_PLANS: OrganizationPlan[] = ["team", "platform"];

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Enable the drift tracking add-on for the organization (UC-P.4, Flow 3.1).
 * Requires a paid plan and active subscription. Adds the add-on as a subscription item.
 */
export async function POST({
  params,
  request,
}: APIContext): Promise<Response> {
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

  if (!isDriftAddOnAvailable()) {
    return jsonResponse(
      {
        error: "Drift add-on is not available",
        code: "ADDON_NOT_AVAILABLE",
      },
      503,
    );
  }

  try {
    const repo = new BillingRepository(db, orgId);
    const account = await repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(orgId.toString());
    }

    if (!PAID_PLANS.includes(account.plan)) {
      return jsonResponse(
        {
          error:
            "Drift add-on is available only on paid plans. Upgrade to Team or Platform.",
          code: "UPGRADE_REQUIRED",
        },
        403,
      );
    }

    if (!account.stripeSubscriptionId) {
      return jsonResponse(
        {
          error: "No active subscription. Subscribe to a plan first.",
          code: "NO_SUBSCRIPTION",
        },
        400,
      );
    }

    if (account.driftTrackingEnabled && !account.driftAddOnCancelAtPeriodEnd) {
      return jsonResponse(
        {
          error: "Drift add-on is already enabled.",
          code: "ALREADY_ENABLED",
        },
        400,
      );
    }

    const { subscriptionItemId } = await addDriftAddOnToSubscription(
      account.stripeSubscriptionId,
    );

    await repo.updateStripeFields({
      driftTrackingEnabled: true,
      driftAddOnSubscriptionItemId: subscriptionItemId,
      driftAddOnCancelAtPeriodEnd: false,
    });

    const actorId = parseUserId(session.user.id);
    if (actorId instanceof Response) return actorId;
    await logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: actorId, type: "user" },
        action: "billing.addon_enable",
        resourceType: "billingAccount",
        resourceId: account._id,
        before: { driftTrackingEnabled: account.driftTrackingEnabled },
        after: { driftTrackingEnabled: true, addOn: "drift" },
        headers: request.headers,
      }),
    );

    return jsonResponse({
      message: "Drift tracking add-on enabled. Drift monitoring and alerts are now available.",
    });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(
      { error: "Failed to enable drift add-on", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
