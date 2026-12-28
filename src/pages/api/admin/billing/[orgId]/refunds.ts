/**
 * Superadmin refunds of an organization's Stripe purchases.
 *
 * GET ?purchase=<id> says how much can be refunded and how much of it is unused.
 * POST { purchaseId, amountCents, revision, requestId, endPlan? } refunds it and removes that share of the credits.
 */
import type { APIContext } from "astro";
import { type Db, ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { logAudit, requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import {
  quoteRefund,
  RefundError,
  refundPurchase,
} from "../../../../../lib/features/billing/workflows/accounts/stripe-reversals";
import { syncSubscription } from "../../../../../lib/features/billing/workflows/accounts/stripe-webhooks";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function authorize({ params, request }: APIContext): Promise<{ db: Db; orgId: ObjectId; userId: string } | Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;
  if (!params.orgId || !ObjectId.isValid(params.orgId)) {
    return jsonResponse({ error: "Invalid organization ID", code: "INVALID_ORG_ID" }, 400);
  }
  return { db, orgId: new ObjectId(params.orgId), userId: session.user.id };
}

const STATUS = { NOT_FOUND: 404, NOT_REFUNDABLE: 409, INVALID_AMOUNT: 400, CHANGED: 409 } as const;

function failed(err: unknown): Response {
  if (err instanceof RefundError) return jsonResponse({ error: err.message, code: err.code }, STATUS[err.code]);
  logger.error({ err }, "refund failed");
  // Stripe's own words say why, such as a payment too old to refund. Only superadmins see them.
  const message = err instanceof Error ? err.message : "unknown error";
  return jsonResponse({ error: `The refund didn't go through: ${message}`, code: "REFUND_FAILED" }, 502);
}

export async function GET(context: APIContext): Promise<Response> {
  const auth = await authorize(context);
  if (auth instanceof Response) return auth;
  const purchase = new URL(context.request.url).searchParams.get("purchase") ?? "";
  if (!ObjectId.isValid(purchase)) return jsonResponse({ error: "Invalid purchase", code: "VALIDATION_ERROR" }, 400);
  try {
    return jsonResponse(await quoteRefund(auth.db, auth.orgId, new ObjectId(purchase)));
  } catch (err) {
    return failed(err);
  }
}

export async function POST(context: APIContext): Promise<Response> {
  const auth = await authorize(context);
  if (auth instanceof Response) return auth;
  const { db, orgId, userId } = auth;

  const body = (await context.request.json().catch(() => null)) as Record<string, unknown> | null;
  const { purchaseId, amountCents, revision, requestId } = body ?? {};
  if (
    typeof purchaseId !== "string" ||
    !ObjectId.isValid(purchaseId) ||
    typeof amountCents !== "number" ||
    typeof revision !== "number" ||
    typeof requestId !== "string" ||
    !requestId
  ) {
    return jsonResponse({ error: "purchaseId, amountCents, revision and requestId are required", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const { purchase, endedSubscriptionId } = await refundPurchase(db, orgId, new ObjectId(purchaseId), {
      amountCents,
      revision,
      requestId: requestId.slice(0, 100),
      endPlan: body?.endPlan === true,
      actorUserId: userId,
    });
    if (endedSubscriptionId) await syncSubscription(db, endedSubscriptionId);
    await logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId: new ObjectId(userId), type: "user" },
        action: "billing.refund",
        resourceType: "billingAccount",
        resourceId: purchase._id,
        after: { amountCents, currency: purchase.currency, planEnded: Boolean(endedSubscriptionId) },
        headers: context.request.headers,
      }),
    );
    return jsonResponse({ refundedCents: amountCents, planEnded: Boolean(endedSubscriptionId) });
  } catch (err) {
    return failed(err);
  }
}
