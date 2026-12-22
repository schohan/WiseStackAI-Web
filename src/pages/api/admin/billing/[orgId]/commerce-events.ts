/**
 * GET /api/admin/billing/:orgId/commerce-events
 *
 * Superadmin purchase and plan-change history for one organization.
 * The JSON shape is the contract a customer-service client should keep using:
 * `{ events, total, limit, offset }`.
 *
 * Query: limit (1–100), offset, kind, paymentStatus.
 */
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import {
  isCommerceEventKind,
  isCommercePaymentStatus,
  type CommerceEventListFilters,
} from "../../../../../lib/features/billing/workflows/accounts/commerce-event.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseOptionalInt(value: string | null): number | undefined {
  if (value == null || value === "") return undefined;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? undefined : n;
}

export async function GET({ params, request }: APIContext): Promise<Response> {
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

  const url = new URL(request.url);
  const kindRaw = url.searchParams.get("kind");
  const statusRaw = url.searchParams.get("paymentStatus");
  if (kindRaw && !isCommerceEventKind(kindRaw)) {
    return jsonResponse(
      { error: "Invalid kind", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (statusRaw && !isCommercePaymentStatus(statusRaw)) {
    return jsonResponse(
      { error: "Invalid paymentStatus", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const filters: CommerceEventListFilters = {};
  const limit = parseOptionalInt(url.searchParams.get("limit"));
  const offset = parseOptionalInt(url.searchParams.get("offset"));
  if (limit !== undefined) filters.limit = limit;
  if (offset !== undefined) filters.offset = offset;
  if (kindRaw && isCommerceEventKind(kindRaw)) filters.kind = kindRaw;
  if (statusRaw && isCommercePaymentStatus(statusRaw)) {
    filters.paymentStatus = statusRaw;
  }

  try {
    const service = new BillingService(db, new ObjectId(orgId));
    const page = await service.listCommerceEvents(filters);
    return jsonResponse(page);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
