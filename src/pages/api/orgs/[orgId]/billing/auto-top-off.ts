/**
 * PUT /api/orgs/[orgId]/billing/auto-top-off
 * Configure automatic credit top-up when balance falls at or below a threshold.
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
import { CREDIT_PACKS, getCreditPack } from "../../../../../lib/features/billing/workflows/accounts/catalog";

import { mockPaymentsDisabledResponse } from "../../../../../lib/features/billing/workflows/accounts/mock-payments";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const adminCheck = await requireOrgAdmin(db, session.user.id, orgId);
  if (adminCheck instanceof Response) return adminCheck;

  let body: { enabled?: boolean; threshold?: number; packId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const enabled = body.enabled === true;
  const threshold =
    typeof body.threshold === "number" && body.threshold >= 0
      ? Math.floor(body.threshold)
      : 0;
  const packId = typeof body.packId === "string" ? body.packId.trim() : "";

  if (enabled) {
    // Top-off adds a mock pack with no payment; turning it off is always allowed.
    const mockOff = mockPaymentsDisabledResponse();
    if (mockOff) return mockOff;
    if (!packId || !getCreditPack(packId)) {
      return jsonResponse(
        { error: "Select a valid credit pack", code: "INVALID_PACK" },
        400,
      );
    }
  }

  try {
    const service = new BillingService(db, orgId);
    const updated = await service.updateAutoTopOff({
      enabled,
      threshold,
      packId: packId || CREDIT_PACKS[0].id,
    });
    return jsonResponse({
      autoTopOff: updated.autoTopOff ?? null,
      creditBalance: updated.creditBalance ?? 0,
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
