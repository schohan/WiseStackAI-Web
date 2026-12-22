import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { BillingService } from "../../../../lib/features/billing/workflows/accounts/billing.service";
import {
  BillingAccountNotFoundError,
  InvalidPlanError,
} from "../../../../lib/features/billing/workflows/accounts/billing.schema";
import { CUSTOMER_PLANS } from "../../../../lib/features/billing/workflows/accounts/plan-config";
import {
  isOrganizationPlan,
  normalizeOrganizationPlan,
} from "../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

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

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { orgId } = params;
  if (!orgId || !ObjectId.isValid(orgId)) {
    return jsonResponse(
      { error: "Invalid organization ID", code: "INVALID_ORG_ID" },
      400,
    );
  }

  try {
    const service = new BillingService(db, new ObjectId(orgId));
    const billing = await service.getBillingStatus();
    return jsonResponse({ billing });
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

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { orgId } = params;
  if (!orgId || !ObjectId.isValid(orgId)) {
    return jsonResponse(
      { error: "Invalid organization ID", code: "INVALID_ORG_ID" },
      400,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const { plan } = body;
  if (!plan || typeof plan !== "string" || !isOrganizationPlan(plan)) {
    return jsonResponse(
      { error: `plan must be one of: ${CUSTOMER_PLANS.join(", ")}`, code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BillingService(db, new ObjectId(orgId));
    const previousPlan = await service.findAccountPlan();
    const actorId = new ObjectId(session.user.id);
    const nextPlan = normalizeOrganizationPlan(plan);
    const updated = await service.changePlan(nextPlan, {
      headers: request.headers,
      actorId,
    });

    if (previousPlan && normalizeOrganizationPlan(previousPlan) !== updated.plan) {
      await service.recordCommerceEvent({
        kind: "plan_change",
        source: "admin",
        paymentStatus: "not_charged",
        creditsAdded: 0,
        planFrom: previousPlan,
        planTo: updated.plan,
        actorUserId: actorId,
        note: "Plan changed by superadmin",
      });
    }

    return jsonResponse({ billing: updated });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof InvalidPlanError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_PLAN" },
        400,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
