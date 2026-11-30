import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import { BillingService } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import type { PlanUsageSummary } from "../../../../../lib/features/billing/workflows/accounts/billing.service";
import { BillingAccountNotFoundError } from "../../../../../lib/features/billing/workflows/accounts/billing.schema";

import { logger } from "../../../../../lib/shared/logger";
import { buildDashboardNotifications } from "../../../../../lib/dashboard/notifications";
import { getWorkspaceResumeUrl } from "../../../../../lib/find/workspace-progress";
import { benchmarkRecordToWorkspaceBenchmark } from "../../../../../lib/features/benchmarks/ui/benchmark-mapper";
import type { WorkspaceBenchmark } from "../../../../../lib/find/types";
import { BenchmarkService } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { getDriftAccess } from "../../../../../lib/features/drift/workflows/watch/drift-access";
import { DriftRepository } from "../../../../../lib/features/drift/workflows/watch/drift.repository";
import type { DriftAlertSummary } from "../../../../../lib/features/drift/workflows/watch/drift.schema";
import { ModelCollectionService } from "../../../../../lib/features/model-collections/workflows/collections/model-collection.service";
import { PresetService } from "../../../../../lib/modules/presets/preset.service";
import {
  computeWorkspaceStats,
  filterScenarioWorkspaces,
  isScenarioWorkspace,
} from "../../../../../lib/find/workspace-stats";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  logger.info({ data }, "jsonResponse");
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface DashboardStats {
  workspaces: {
    total: number;
    archived: number;
    benchmarkCount: number;
  };
  members: { total: number };
  datasets: { total: number };
  collections: { total: number };
}

interface GettingStarted {
  hasWorkspace: boolean;
  hasDataset: boolean;
  hasBenchmark: boolean;
}

interface MonitoringWorkspace {
  presetId: string;
  name: string;
  scenarioId?: string;
}

interface RecentWorkspaceSummary {
  id: string;
  name: string;
  updatedAt: string;
  benchmarkCount: number;
  resumeHref: string;
}

export async function GET({
  params,
  request,
  url,
}: APIContext): Promise<Response> {
  logger.info({ params, request }, "GET /api/orgs/[orgId]/dashboard");
  
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    url.searchParams.get("teamId"),
  );
  if (teamIdResult instanceof Response) return teamIdResult;
  const teamFilter = { organizationId: orgId, teamId: teamIdResult };

  try {
    const orgFilter = teamFilter;
    // Decisions made without a benchmark are stored as benchmarks of kind "decision"; they are not benchmarks.
    const benchmarkFilter = { ...orgFilter, kind: { $ne: "decision" } };

    const currentUserOid = new ObjectId(session.user.id);
    const superadminUserIds = await getSuperadminUserIds(db);
    const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));

    const collectionService = new ModelCollectionService(db, orgId);

    const [
      benchmarksTotal,
      membersTotal,
      datasetsTotal,
      recentBenchmarks,
      accessiblePresets,
      modelCollections,
    ] = await Promise.all([
      db.collection("benchmarks").countDocuments(benchmarkFilter),
      db.collection("memberships").countDocuments({ organizationId: orgId, teamId: null }),
      db.collection("goldenDatasets").countDocuments(orgFilter),
      db.collection<{
        _id: ObjectId;
        name?: string;
        status: string;
        presetId?: ObjectId;
        completedAt?: Date;
        createdAt?: Date;
        recommendations?: {
          selectedTier?: string;
          selectedModel?: { modelName?: string; providerName?: string };
        };
      }>("benchmarks")
        .find(benchmarkFilter)
        .sort({ updatedAt: -1, createdAt: -1 })
        .limit(8)
        .toArray(),
      new PresetService(db, orgId).listPresets(teamIdResult, {
        excludeCreatedByUserIds: isSuperadmin ? undefined : superadminUserIds,
        userId: currentUserOid,
      }),
      collectionService.listCollections(teamIdResult, {
        excludeCreatedByUserIds: isSuperadmin ? undefined : superadminUserIds,
        userId: currentUserOid,
      }),
    ]);

    const scenarioWorkspaces = filterScenarioWorkspaces(accessiblePresets);

    const benchmarkService = new BenchmarkService(db, orgId);
    const teamBenchmarks = await benchmarkService.listBenchmarks(teamIdResult);
    const benchmarksByWorkspace: Record<string, WorkspaceBenchmark[]> = {};
    for (const doc of teamBenchmarks) {
      const presetId = doc.presetId?.toString();
      if (!presetId) continue;
      const ev = benchmarkRecordToWorkspaceBenchmark(
        doc as unknown as Record<string, unknown>,
      );
      (benchmarksByWorkspace[presetId] ??= []).push(ev);
    }

    const workspaceStats = computeWorkspaceStats(
      scenarioWorkspaces,
      benchmarksByWorkspace,
    );

    const stats: DashboardStats = {
      workspaces: workspaceStats,
      members: { total: membersTotal },
      datasets: { total: datasetsTotal },
      collections: { total: modelCollections.length },
    };

    const recentWorkspaces: RecentWorkspaceSummary[] = [...scenarioWorkspaces]
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
      .slice(0, 6)
      .map((w) => {
        const evs = benchmarksByWorkspace[w._id] ?? [];
        return {
          id: w._id,
          name: w.name,
          updatedAt: w.updatedAt,
          benchmarkCount: evs.length,
          resumeHref: getWorkspaceResumeUrl(w, evs),
        };
      });

    const gettingStarted: GettingStarted = {
      hasWorkspace: workspaceStats.total > 0,
      hasDataset: datasetsTotal > 0,
      hasBenchmark: benchmarksTotal > 0,
    };

    const driftAccess = await getDriftAccess(db, orgId);
    let driftNotifications: DriftAlertSummary[] = [];
    if (driftAccess.featureEnabled) {
      const driftRepo = new DriftRepository(db, orgId);
      driftNotifications = await driftRepo.listRecentAlerts(5);
    }

    const monitoringEvals = await db
      .collection<{
        _id: { toString(): string };
        name: string;
        scenarioId?: string;
        presetId?: { toString(): string };
      }>("benchmarks")
      .find({
        organizationId: orgId,
        teamId: teamIdResult,
        "driftWatch.enabled": true,
        approvedModel: { $exists: true },
      })
      .project({ name: 1, scenarioId: 1, presetId: 1 })
      .limit(8)
      .toArray();

    const monitoringWorkspaces: MonitoringWorkspace[] = monitoringEvals.map((e) => ({
      presetId: e.presetId?.toString() ?? "",
      name: e.name,
      scenarioId: e.scenarioId,
    }));

    const notifications = buildDashboardNotifications(
      driftNotifications,
      recentBenchmarks,
    );

    let planUsage: PlanUsageSummary | null = null;
    const billingPerm = await requirePermission(
      db,
      session.user.id,
      orgId,
      "billing.view",
    );
    if (!(billingPerm instanceof Response)) {
      try {
        planUsage = await new BillingService(db, orgId).getPlanUsageSummary();
      } catch (err) {
        if (!(err instanceof BillingAccountNotFoundError)) {
          throw err;
        }
      }
    }

    return jsonResponse({
      stats,
      recentWorkspaces,
      gettingStarted,
      notifications,
      driftAccess,
      monitoringWorkspaces,
      planUsage,
    });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
