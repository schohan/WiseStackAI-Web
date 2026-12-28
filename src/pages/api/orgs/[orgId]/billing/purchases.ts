import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  findCommerceEventByKey,
  listCommerceEvents,
} from "../../../../../lib/features/billing/workflows/accounts/commerce-event.repository";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function wholeNumber(value: string | null): number | undefined {
  return value && /^\d+$/.test(value) ? Number(value) : undefined;
}

/**
 * The organization's purchases, plan changes and payments, newest first. Query: limit, offset.
 * With `key`, only whether that one purchase is paid yet, for the page a buyer returns to.
 */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "billing.view");
  if (permCheck instanceof Response) return permCheck;

  const query = new URL(request.url).searchParams;
  const key = query.get("key");

  try {
    if (key) {
      const purchase = await findCommerceEventByKey(db, orgId, key);
      if (!purchase) return jsonResponse({ error: "Purchase not found", code: "NOT_FOUND" }, 404);
      return jsonResponse({
        paymentStatus: purchase.paymentStatus,
        creditsAdded: purchase.creditsAdded,
        planTo: purchase.planTo,
      });
    }

    const page = await listCommerceEvents(db, orgId, {
      settledOnly: true,
      limit: wholeNumber(query.get("limit")),
      offset: wholeNumber(query.get("offset")),
    });
    // Notes, references and staff addresses are for support, not for customers.
    const purchases = page.events.map((event) => ({
      id: event.id,
      kind: event.kind,
      paymentStatus: event.paymentStatus,
      automatic: event.automatic,
      creditsAdded: event.creditsAdded,
      amountCents: event.amountCents,
      currency: event.currency,
      refundedCents: event.refundedCents,
      creditsRemoved: event.creditsRemoved,
      dispute: event.dispute,
      planFrom: event.planFrom,
      planTo: event.planTo,
      createdAt: event.settledAt ?? event.createdAt,
    }));
    return jsonResponse({ purchases, total: page.total });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
