import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  createCheckoutSession,
  getPriceIdForPlan,
  getCreditPackById,
  isStripeConfigured,
} from "../../../../../lib/modules/billing/stripe";
import {
  normalizeOrganizationPlan,
} from "../../../../../lib/modules/organization/organization.schema";
import { PAID_PLANS } from "../../../../../lib/modules/billing/plan-config";
import { BillingRepository } from "../../../../../lib/modules/billing/billing.repository";
import { BillingAccountNotFoundError } from "../../../../../lib/modules/billing/billing.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../../../lib/modules/organization/organization.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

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

  let body: {
    mode?: string;
    priceId?: string;
    plan?: string;
    packId?: string;
    successUrl?: string;
    cancelUrl?: string;
    creditsAmount?: number;
  };
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const mode = body.mode === "one_time" ? "one_time" : "subscription";
  let priceId = typeof body.priceId === "string" ? body.priceId : undefined;
  let creditsAmount: number | undefined =
    mode === "one_time" && typeof body.creditsAmount === "number"
      ? body.creditsAmount
      : undefined;

  if (mode === "subscription" && !priceId && body.plan) {
    const plan = normalizeOrganizationPlan(body.plan);
    if (PAID_PLANS.includes(plan)) {
      priceId = getPriceIdForPlan(plan);
    }
  }

  // Task 4.5: one-time credit top-up — allow packId to resolve to priceId + creditsAmount
  if (mode === "one_time" && typeof body.packId === "string") {
    const pack = getCreditPackById(body.packId);
    if (!pack) {
      return jsonResponse(
        { error: "Invalid or unavailable credit pack", code: "INVALID_PACK" },
        400,
      );
    }
    priceId = pack.priceId;
    creditsAmount = pack.credits;
  }

  const successUrl = typeof body.successUrl === "string" ? body.successUrl : undefined;
  const cancelUrl = typeof body.cancelUrl === "string" ? body.cancelUrl : undefined;

  if (!priceId || !successUrl || !cancelUrl) {
    return jsonResponse(
      {
        error: "Missing required fields: priceId, plan (subscription), or packId (one_time); successUrl; cancelUrl",
        code: "MISSING_FIELDS",
      },
      400,
    );
  }

  if (mode === "one_time" && (creditsAmount == null || creditsAmount <= 0)) {
    return jsonResponse(
      { error: "creditsAmount or packId required for one_time checkout", code: "INVALID_CREDITS" },
      400,
    );
  }

  try {
    const org = await db
      .collection(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: orgId });
    const customerEmail =
      (session.user as { email?: string }).email ?? undefined;
    const customerName = (org as { name?: string } | null)?.name ?? undefined;

    const result = await createCheckoutSession({
      orgId,
      db,
      mode,
      priceId,
      successUrl,
      cancelUrl,
      customerEmail,
      customerName,
      creditsAmount,
    });

    if (!result.url) {
      return jsonResponse(
        { error: "Failed to create checkout session", code: "CHECKOUT_ERROR" },
        500,
      );
    }

    return jsonResponse(
      { sessionId: result.sessionId, url: result.url },
      201,
    );
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(
      { error: "Failed to create checkout session", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
