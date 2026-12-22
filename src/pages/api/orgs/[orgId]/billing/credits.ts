import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import type { CreditUsageHistoryFilters } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseOptionalInt(value: string | null | undefined): number | undefined {
  if (value == null) return undefined;
  const n = parseInt(value, 10);
  return Number.isNaN(n) ? undefined : n;
}

function parseOptionalDate(value: string | null | undefined): Date | undefined {
  if (value == null) return undefined;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? undefined : d;
}

/**
 * GET /api/orgs/:orgId/billing/credits
 * Returns credit balance and optional usage history (UC-P.2, Flow 2.1).
 * Query params: includeHistory (boolean), limit (number), offset (number), from (ISO date), to (ISO date).
 */
export async function GET({
  params,
  request,
}: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "billing.view",
  );
  if (permCheck instanceof Response) return permCheck;

  const url = new URL(request.url);
  const includeHistory =
    url.searchParams.get("includeHistory") === "true" ||
    url.searchParams.get("includeHistory") === "1";
  const limit = parseOptionalInt(url.searchParams.get("limit"));
  const offset = parseOptionalInt(url.searchParams.get("offset"));
  const from = parseOptionalDate(url.searchParams.get("from"));
  const to = parseOptionalDate(url.searchParams.get("to"));

  try {
    const service = new BillingService(db, orgId);
    const balance = await service.getBalance();

    const filters: CreditUsageHistoryFilters = {};
    if (limit !== undefined) filters.limit = Math.min(limit, 100);
    if (offset !== undefined) filters.offset = Math.max(0, offset);
    if (from !== undefined) filters.from = from;
    if (to !== undefined) filters.to = to;

    const payload: {
      balance: number;
      usageHistory?: Awaited<ReturnType<BillingService["getUsageHistory"]>>;
    } = { balance };

    if (includeHistory) {
      payload.usageHistory = await service.getUsageHistory(filters);
    }

    return jsonResponse(payload);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
