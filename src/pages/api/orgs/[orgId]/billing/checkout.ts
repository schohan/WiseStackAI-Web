import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  createCheckoutSession,
} from "../../../../../lib/features/billing/workflows/accounts/stripe";
import {
  normalizeOrganizationPlan,
} from "../../../../../lib/modules/organization/organization.schema";
import { getCreditPack, getPaidPlan } from "../../../../../lib/features/billing/workflows/accounts/catalog";
import { getStripePriceId } from "../../../../../lib/features/billing/workflows/accounts/stripe-catalog";
import { isStripeConfigured, sellingPausedResponse } from "../../../../../lib/features/billing/workflows/accounts/stripe-client";
import { BillingRepository } from "../../../../../lib/features/billing/workflows/accounts/billing.repository";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { ORGANIZATIONS_COLLECTION } from "../../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../../lib/shared/logger";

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
  const paused = sellingPausedResponse();
  if (paused) return paused;

  let body: {
    mode?: string;
    plan?: string;
    packId?: string;
    successUrl?: string;
    cancelUrl?: string;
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
  const packId = typeof body.packId === "string" ? body.packId : "";
  const requestedPlan = typeof body.plan === "string" ? body.plan : "";

  // The browser names a pack or a plan. Its price and credits come from the server only.
  const targetPlan = mode === "subscription" ? normalizeOrganizationPlan(requestedPlan) : null;
  const item = targetPlan ? getPaidPlan(targetPlan) : getCreditPack(packId);
  if (!item) {
    return targetPlan
      ? jsonResponse({ error: "Choose a plan that can be bought online", code: "INVALID_PLAN" }, 400)
      : jsonResponse({ error: "Invalid or unavailable credit pack", code: "INVALID_PACK" }, 400);
  }
  // Plan credits come with each paid invoice; a pack's are fixed when it is bought.
  const creditsAmount = mode === "one_time" ? item.credits : undefined;

  const successUrl = typeof body.successUrl === "string" ? body.successUrl : undefined;
  const cancelUrl = typeof body.cancelUrl === "string" ? body.cancelUrl : undefined;

  if (!successUrl || !cancelUrl) {
    return jsonResponse(
      { error: "Missing required fields: successUrl, cancelUrl", code: "MISSING_FIELDS" },
      400,
    );
  }

  try {
    const account = await new BillingRepository(db, orgId).findByOrg();
    if (mode === "subscription" && account?.stripeSubscriptionId) {
      return jsonResponse(
        {
          error: "This organization already has a subscription. Change its plan instead.",
          code: "SUBSCRIPTION_EXISTS",
        },
        409,
      );
    }

    const org = await db
      .collection(ORGANIZATIONS_COLLECTION)
      .findOne({ _id: orgId });
    const customerEmail =
      (session.user as { email?: string }).email ?? undefined;
    const customerName = (org as { name?: string } | null)?.name ?? undefined;

    const actorUserId = ObjectId.isValid(session.user.id) ? session.user.id : undefined;
    const result = await createCheckoutSession({
      orgId,
      db,
      mode,
      priceId: await getStripePriceId(item),
      successUrl,
      cancelUrl,
      customerEmail,
      customerName,
      creditsAmount,
      actorUserId,
      packId: mode === "one_time" ? packId : undefined,
      plan: targetPlan ?? undefined,
    });

    if (!result.url) {
      return jsonResponse(
        { error: "Failed to create checkout session", code: "CHECKOUT_ERROR" },
        500,
      );
    }

    await new BillingService(db, orgId).recordCommerceEvent({
      kind: mode === "one_time" ? "credit_purchase" : "plan_change",
      source: "stripe",
      paymentStatus: "pending",
      creditsAdded: creditsAmount ?? 0,
      currency: "usd",
      packId: mode === "one_time" ? packId : null,
      planFrom: account?.plan ?? null,
      planTo: targetPlan,
      actorUserId: actorUserId ? new ObjectId(actorUserId) : null,
      idempotencyKey: result.commerceEventKey,
      referenceId: result.sessionId,
      note: mode === "one_time" ? "Checkout started" : "Subscription checkout started",
    });

    logger.info(
      { orgId: orgId.toString(), stripeSessionId: result.sessionId, item: targetPlan ?? packId },
      "Stripe checkout started",
    );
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
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Failed to create checkout session", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
