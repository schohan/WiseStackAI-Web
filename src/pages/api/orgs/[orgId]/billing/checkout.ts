import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  createCheckoutSession,
  isStripeConfigured,
} from "../../../../../lib/modules/billing/stripe";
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

  let body: { mode?: string; priceId?: string; successUrl?: string; cancelUrl?: string; creditsAmount?: number };
  try {
    body = await request.json();
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const mode = body.mode === "one_time" ? "one_time" : "subscription";
  const priceId = typeof body.priceId === "string" ? body.priceId : undefined;
  const successUrl = typeof body.successUrl === "string" ? body.successUrl : undefined;
  const cancelUrl = typeof body.cancelUrl === "string" ? body.cancelUrl : undefined;
  const creditsAmount =
    mode === "one_time" && typeof body.creditsAmount === "number"
      ? body.creditsAmount
      : undefined;

  if (!priceId || !successUrl || !cancelUrl) {
    return jsonResponse(
      {
        error: "Missing required fields: priceId, successUrl, cancelUrl",
        code: "MISSING_FIELDS",
      },
      400,
    );
  }

  if (mode === "one_time" && (creditsAmount == null || creditsAmount <= 0)) {
    return jsonResponse(
      { error: "creditsAmount required and must be positive for one_time", code: "INVALID_CREDITS" },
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
