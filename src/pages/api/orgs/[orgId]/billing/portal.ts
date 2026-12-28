import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  createPortalSession,
  getOrCreateStripeCustomer,
} from "../../../../../lib/features/billing/workflows/accounts/stripe";
import { isStripeConfigured } from "../../../../../lib/features/billing/workflows/accounts/stripe-client";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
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

  let body: { returnUrl?: string };
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const returnUrl =
    typeof body.returnUrl === "string" && body.returnUrl
      ? body.returnUrl
      : undefined;

  if (!returnUrl) {
    return jsonResponse(
      { error: "returnUrl is required", code: "MISSING_RETURN_URL" },
      400,
    );
  }

  try {
    const customerId = await getOrCreateStripeCustomer({
      orgId,
      db,
      email: (session.user as { email?: string }).email,
      name: undefined,
    });

    const { url } = await createPortalSession(customerId, returnUrl);
    return jsonResponse({ url }, 200);
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Failed to create portal session", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
