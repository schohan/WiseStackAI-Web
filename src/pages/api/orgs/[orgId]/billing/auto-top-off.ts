/**
 * GET and PUT /api/orgs/[orgId]/billing/auto-top-off
 * Buys a credit pack when the balance is at or below a threshold: with the saved card through Stripe,
 * or with no payment where payments are simulated.
 */
import type { APIContext } from "astro";
import type { Db, ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  logAudit,
  parseObjectId,
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import {
  getAutoTopOff,
  turnOffAutoTopOff,
  turnOnAutoTopOff,
} from "../../../../../lib/features/billing/workflows/accounts/auto-top-off";
import { autoTopOffProblem } from "../../../../../lib/features/billing/workflows/accounts/auto-top-off-settings";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { getCreditPack } from "../../../../../lib/features/billing/workflows/accounts/catalog";
import {
  mockPaymentsDisabledResponse,
  mockPaymentsEnabled,
} from "../../../../../lib/features/billing/workflows/accounts/mock-payments";
import { isStripeConfigured, sellingPausedResponse } from "../../../../../lib/features/billing/workflows/accounts/stripe-client";
import { createAuditEntry } from "../../../../../lib/modules/audit/audit.helper";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

interface AutoTopOffBody {
  enabled?: boolean;
  threshold?: number;
  packId?: string;
  monthlyLimitUsd?: number;
  /** The customer ticked the agreement. */
  agreed?: boolean;
  /** Add another card instead of charging the saved one. */
  newCard?: boolean;
  returnUrl?: string;
}

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function errorResponse(err: unknown): Response {
  if (err instanceof BillingAccountNotFoundError) {
    return jsonResponse({ error: err.message, code: "BILLING_NOT_FOUND" }, 404);
  }
  logger.error({ err }, "request failed");
  return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "billing.manage");
  if (permCheck instanceof Response) return permCheck;

  if (!isStripeConfigured()) {
    return jsonResponse({ error: "Billing is not configured", code: "STRIPE_NOT_CONFIGURED" }, 503);
  }
  try {
    return jsonResponse(await getAutoTopOff(db, orgId));
  } catch (err) {
    return errorResponse(err);
  }
}

/** Adds the pack with no payment, on a demo or development deployment. */
async function saveSimulated(db: Db, orgId: ObjectId, body: AutoTopOffBody): Promise<Response> {
  const packId = typeof body.packId === "string" ? body.packId.trim() : "";
  if (!getCreditPack(packId)) {
    return jsonResponse({ error: "Select a valid credit pack", code: "INVALID_PACK" }, 400);
  }
  const threshold =
    typeof body.threshold === "number" && body.threshold >= 0 ? Math.floor(body.threshold) : 0;
  const updated = await new BillingService(db, orgId).updateAutoTopOff({
    enabled: true,
    threshold,
    packId,
  });
  return jsonResponse({
    autoTopOff: updated.autoTopOff ?? null,
    creditBalance: updated.creditBalance ?? 0,
  });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "billing.manage");
  if (permCheck instanceof Response) return permCheck;

  let body: AutoTopOffBody;
  try {
    body = (await request.json()) as AutoTopOffBody;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const userId = parseObjectId(session.user.id, "userId");
  if (userId instanceof Response) return userId;
  const audit = (after: Record<string, unknown>) =>
    logAudit(
      db,
      createAuditEntry({
        organizationId: orgId,
        actor: { userId, type: "user" },
        action: "billing.auto_top_off_update",
        resourceType: "billingAccount",
        resourceId: null,
        before: null,
        after,
        headers: request.headers,
      }),
    );

  try {
    // Turning it off is always allowed, whatever the deployment's payment settings.
    if (body.enabled !== true) {
      await turnOffAutoTopOff(db, orgId);
      await audit({ enabled: false });
      return jsonResponse({ status: "off" });
    }
    if (mockPaymentsEnabled()) return await saveSimulated(db, orgId, body);
    if (!isStripeConfigured()) {
      return (
        mockPaymentsDisabledResponse() ??
        jsonResponse({ error: "Billing is not configured", code: "STRIPE_NOT_CONFIGURED" }, 503)
      );
    }

    const paused = sellingPausedResponse();
    if (paused) return paused;

    const choice = {
      threshold: Number(body.threshold),
      packId: String(body.packId ?? ""),
      monthlyLimitUsd: Number(body.monthlyLimitUsd),
    };
    const pack = getCreditPack(choice.packId);
    const problem = autoTopOffProblem(choice);
    if (problem || !pack) {
      return jsonResponse({ error: problem ?? "Choose a credit pack.", code: "INVALID_SETTINGS" }, 400);
    }
    if (body.agreed !== true) {
      return jsonResponse(
        { error: "Tick the box to agree to the charges.", code: "CONSENT_REQUIRED" },
        400,
      );
    }
    if (typeof body.returnUrl !== "string" || !body.returnUrl) {
      return jsonResponse({ error: "returnUrl is required", code: "MISSING_RETURN_URL" }, 400);
    }
    const result = await turnOnAutoTopOff(db, orgId, {
      choice,
      pack,
      userId,
      newCard: body.newCard === true,
      returnUrl: body.returnUrl,
      customerEmail: (session.user as { email?: string }).email,
    });
    await audit({ enabled: true, ...choice, status: result.status });
    return jsonResponse(result);
  } catch (err) {
    return errorResponse(err);
  }
}
