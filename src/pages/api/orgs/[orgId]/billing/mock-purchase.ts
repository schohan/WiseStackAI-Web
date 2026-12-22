/**
 * POST /api/orgs/[orgId]/billing/mock-purchase
 * Simulated credit purchase for development/demo. Org admins (and superadmin) only.
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requireOrgAdmin,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { getMockCreditPackById } from "../../../../../lib/features/billing/workflows/accounts/mock-credit-packs";

import { mockPaymentsDisabledResponse } from "../../../../../lib/features/billing/workflows/accounts/mock-payments";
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

  const adminCheck = await requireOrgAdmin(db, session.user.id, orgId);
  if (adminCheck instanceof Response) return adminCheck;

  const mockOff = mockPaymentsDisabledResponse();
  if (mockOff) return mockOff;

  let body: { packId?: string };
  try {
    body = (await request.json()) as { packId?: string };
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const packId = typeof body.packId === "string" ? body.packId.trim() : "";
  const pack = getMockCreditPackById(packId);
  if (!pack) {
    return jsonResponse(
      { error: "Invalid credit pack", code: "INVALID_PACK" },
      400,
    );
  }

  const referenceId = `mock_${packId}_${Date.now()}`;

  try {
    const service = new BillingService(db, orgId);
    const actorId = new ObjectId(session.user.id);
    const newBalance = await service.addCredits(
      pack.credits,
      "top_up",
      { referenceId },
      {
        headers: request.headers,
        actorId,
      },
    );
    await service.recordCommerceEvent({
      kind: "credit_purchase",
      source: "mock",
      paymentStatus: "simulated",
      creditsAdded: pack.credits,
      amountCents: Math.round(pack.priceUsd * 100),
      currency: "usd",
      packId: pack.id,
      actorUserId: actorId,
      idempotencyKey: referenceId,
      referenceId,
    });
    return jsonResponse({
      balance: newBalance,
      added: pack.credits,
      packId: pack.id,
      mock: true,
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
