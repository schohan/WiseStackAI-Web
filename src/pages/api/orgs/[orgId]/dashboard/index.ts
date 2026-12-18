import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import type { PlanUsageSummary } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { logger } from "../../../../../lib/shared/logger";
import { buildDashboardNotifications } from "../../../../../lib/dashboard/notifications";
import { getDriftAccess } from "../../../../../lib/features/drift/workflows/watch/drift-access";
import { DriftRepository } from "../../../../../lib/features/drift/workflows/watch/drift.repository";
import type { DriftAlertSummary } from "../../../../../lib/features/drift/workflows/watch/drift.schema";

/**
 * The dashboard's own data: organization member count, recent activity (benchmarks and drift
 * alerts) and plan usage. Projects and what they need come from the project summaries the Projects
 * page uses (`src/lib/find/project-summaries.ts`).
 */
export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
  logger.info({ params }, "GET /api/orgs/[orgId]/dashboard");

  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const teamId = await resolveTeamIdForRequest(db, request, orgId, session.user.id, url.searchParams.get("teamId"));
  if (teamId instanceof Response) return teamId;

  try {
    const [membersTotal, recentBenchmarks, driftAccess] = await Promise.all([
      db.collection("memberships").countDocuments({ organizationId: orgId, teamId: null }),
      db
        .collection<Parameters<typeof buildDashboardNotifications>[1][number] & { updatedAt?: Date }>("benchmarks")
        // Decisions made without a benchmark are stored as benchmarks of kind "decision"; they are not activity here.
        .find({ organizationId: orgId, teamId, kind: { $ne: "decision" } })
        .sort({ updatedAt: -1, createdAt: -1 })
        .limit(8)
        .toArray(),
      getDriftAccess(db, orgId),
    ]);

    let driftAlerts: DriftAlertSummary[] = [];
    if (driftAccess.featureEnabled) {
      driftAlerts = await new DriftRepository(db, orgId).listRecentAlerts(5);
    }

    let planUsage: PlanUsageSummary | null = null;
    const billingPerm = await requirePermission(db, session.user.id, orgId, "billing.view");
    if (!(billingPerm instanceof Response)) {
      try {
        planUsage = await new BillingService(db, orgId).getPlanUsageSummary();
      } catch (err) {
        if (!(err instanceof BillingAccountNotFoundError)) throw err;
      }
    }

    return jsonResponse({
      members: { total: membersTotal },
      notifications: buildDashboardNotifications(driftAlerts, recentBenchmarks, 5),
      planUsage,
    });
  } catch (err) {
    logger.error({ err }, "GET /api/orgs/[orgId]/dashboard failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
