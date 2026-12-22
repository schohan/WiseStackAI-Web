import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  logAudit,
  parseUserId,
} from "../../../../../../../lib/middleware";
import { isStripeConfigured } from "../../../../../../../lib/features/billing/workflows/accounts/stripe";
import { BillingRepository } from "../../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { createAuditEntry } from "../../../../../../../lib/modules/audit/audit.helper";
import { logger } from "../../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Cancel the drift tracking add-on at the end of the current billing period (UC-P.4, Flow 3.2).
 * No refund for partial period. Access continues until period end; then add-on is removed.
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

  try {
    const repo = new BillingRepository(db, orgId);
    const account = await repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(orgId.toString());
    }

    if (!account.driftTrackingEnabled) {
      return jsonResponse(
        {
          error: "Drift add-on is not enabled.",
          code: "NOT_ENABLED",
        },
        400,
      );
    }

    if (account.driftAddOnCancelAtPeriodEnd) {
      return jsonResponse(
        {
          message:
            "Drift add-on is already scheduled to cancel at the end of the billing period.",
        },
        200,
      );
    }

    if (!account.driftAddOnSubscriptionItemId) {
      return jsonResponse(
        {
          error: "Drift add-on state is inconsistent. Please contact support.",
          code: "INVALID_STATE",
        },
        400,
      );
    }

    await repo.updateStripeFields({ driftAddOnCancelAtPeriodEnd: true });

    const actorId = parseUserId(session.user.id);
    if (actorId instanceof Response) return actorId;
    await logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: actorId, type: "user" },
        action: "billing.addon_cancel",
        resourceType: "billingAccount",
        resourceId: account._id,
        before: { driftAddOnCancelAtPeriodEnd: false },
        after: {
          driftAddOnCancelAtPeriodEnd: true,
          addOn: "drift",
          effectiveEnd: account.currentPeriodEndsAt,
        },
        headers: request.headers,
      }),
    );

    return jsonResponse({
      message:
        "Drift add-on will be cancelled at the end of the current billing period. No refund for the partial period. Access continues until then.",
      currentPeriodEndsAt: account.currentPeriodEndsAt?.toISOString(),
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
      { error: "Failed to cancel drift add-on", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
