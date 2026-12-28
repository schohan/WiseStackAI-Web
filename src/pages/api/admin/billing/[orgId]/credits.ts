import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import {
  BillingAccountNotFoundError,
  CreditBalanceUnchangedError,
  InsufficientCreditsError,
} from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import {
  CREDIT_ADJUSTMENT_REASON_MAX,
  creditAmountError,
  isCreditAdjustmentMode,
} from "../../../../../lib/features/billing/workflows/accounts/credit-adjustment";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Adds, takes away or sets an organization's credits. Body: mode (add, subtract or set), amount,
 * reason. The change and its audit entry are saved together.
 */
export async function POST({ params, request }: APIContext): Promise<Response> {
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

  const { mode, amount } = body;
  if (!isCreditAdjustmentMode(mode)) {
    return jsonResponse(
      { error: "mode must be add, subtract or set", code: "VALIDATION_ERROR" },
      400,
    );
  }
  const amountError = creditAmountError(mode, amount);
  if (amountError) {
    return jsonResponse({ error: amountError, code: "VALIDATION_ERROR" }, 400);
  }

  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!reason || reason.length > CREDIT_ADJUSTMENT_REASON_MAX) {
    return jsonResponse(
      {
        error: `Give a reason of up to ${CREDIT_ADJUSTMENT_REASON_MAX} characters.`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  try {
    const result = await new BillingService(db, new ObjectId(orgId)).adjustCredits(
      { mode, amount: amount as number, reason },
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
    );
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof InsufficientCreditsError) {
      return jsonResponse(
        {
          error: `Only ${Math.max(0, err.balance).toLocaleString("en-US")} credits are left, so ${err.required.toLocaleString("en-US")} can't be taken away.`,
          code: "INSUFFICIENT_CREDITS",
          balance: err.balance,
        },
        409,
      );
    }
    if (err instanceof CreditBalanceUnchangedError) {
      return jsonResponse(
        { error: err.message, code: "BALANCE_UNCHANGED", balance: err.balance },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
