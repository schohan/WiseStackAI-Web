/**
 * POST /api/orgs/[orgId]/billing/add-ons/drift/enable
 * Drift monitoring is included on every paid plan and metered via credits (no Stripe add-on).
 */
import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  logAudit,
  parseUserId,
} from "../../../../../../../lib/middleware";
import { BillingRepository } from "../../../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { createAuditEntry } from "../../../../../../../lib/modules/audit/audit.helper";
import { normalizeOrganizationPlan } from "../../../../../../../lib/modules/organization/organization.schema";
import { estimateDriftMonitorCredits } from "../../../../../../../lib/features/billing/workflows/accounts/credit-costs";
import { isDriftEnabledForPlan } from "../../../../../../../lib/features/billing/workflows/accounts/plan-config";
import { logger } from "../../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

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

  try {
    const repo = new BillingRepository(db, orgId);
    const account = await repo.findByOrg();
    if (!account) {
      throw new BillingAccountNotFoundError(orgId.toString());
    }

    const plan = normalizeOrganizationPlan(account.plan);
    if (!isDriftEnabledForPlan(plan)) {
      return jsonResponse(
        {
          error:
            "Drift monitoring is available on paid plans. Upgrade from Free to enable monitoring (usage is credit-metered).",
          code: "UPGRADE_REQUIRED",
          requiredPlan: "starter",
        },
        403,
      );
    }

    const balance = account.creditBalance ?? 0;
    if (balance < estimateDriftMonitorCredits(1)) {
      return jsonResponse(
        {
          error:
            "Drift monitoring needs credits. Add credits to your balance to enable it.",
          code: "INSUFFICIENT_CREDITS",
        },
        402,
      );
    }

    if (account.driftTrackingEnabled) {
      return jsonResponse({
        driftTrackingEnabled: true,
        message: "Drift monitoring is already enabled for your plan.",
      });
    }

    // Check the session before changing anything, so a bad session can't enable the add-on unaudited.
    const actorId = parseUserId(session.user.id);
    if (actorId instanceof Response) return actorId;

    await repo.updateStripeFields({
      driftTrackingEnabled: true,
      driftAddOnCancelAtPeriodEnd: false,
    });

    await logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: actorId, type: "user" },
        action: "billing.addon_enable",
        resourceType: "billingAccount",
        resourceId: account._id,
        after: { driftTrackingEnabled: true, plan },
        headers: request.headers,
      }),
    );

    return jsonResponse({
      driftTrackingEnabled: true,
      message:
        "Drift monitoring enabled. Usage is metered from your credit balance.",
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
