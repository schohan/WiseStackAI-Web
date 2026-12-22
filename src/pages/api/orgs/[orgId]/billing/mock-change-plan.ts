/**
 * POST /api/orgs/[orgId]/billing/mock-change-plan
 * Simulated plan tier change for development/demo. Org admins (and superadmin) only.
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
import {
  BillingAccountNotFoundError,
  InvalidPlanError,
} from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { isMockSelfServePlan } from "../../../../../lib/features/billing/workflows/accounts/plan-tiers";
import type { OrganizationPlan } from "../../../../../lib/modules/organization/organization.schema";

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

  let body: { plan?: string };
  try {
    body = (await request.json()) as { plan?: string };
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const planRaw = typeof body.plan === "string" ? body.plan.trim() : "";
  if (!isMockSelfServePlan(planRaw)) {
    return jsonResponse(
      {
        error: "plan must be one of: free, starter, growth",
        code: "INVALID_PLAN",
      },
      400,
    );
  }

  const targetPlan = planRaw as OrganizationPlan;

  try {
    const service = new BillingService(db, orgId);
    const result = await service.applyMockPlanChange(targetPlan, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({
      mock: true,
      plan: result.plan,
      limits: result.limits,
      maxProjects: result.limits.maxProjects,
      creditBalance: result.creditBalance,
      planChanged: result.planChanged,
    });
  } catch (err) {
    if (err instanceof BillingAccountNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "BILLING_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof InvalidPlanError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_PLAN" },
        400,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
