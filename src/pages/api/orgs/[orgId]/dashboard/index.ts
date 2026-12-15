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
import { getProjectResumeUrl } from "../../../../../lib/find/project-progress";
import { benchmarkRecordToProjectBenchmark } from "../../../../../lib/features/benchmarks/ui/benchmark-mapper";
import type { ProjectBenchmark } from "../../../../../lib/find/types";
import { BenchmarkService } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { getDriftAccess } from "../../../../../lib/features/drift/workflows/watch/drift-access";
import { DriftRepository } from "../../../../../lib/features/drift/workflows/watch/drift.repository";
import type { DriftAlertSummary } from "../../../../../lib/features/drift/workflows/watch/drift.schema";
import { ModelCollectionService } from "../../../../../lib/features/model-collections/workflows/collections/model-collection.service";
import { ProjectService } from "../../../../../lib/modules/projects/project.service";
import {
  computeProjectStats,
  toProjectViews,
} from "../../../../../lib/find/project-stats";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  logger.info({ data }, "jsonResponse");
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

interface DashboardStats {
  projects: {
    total: number;
    archived: number;
    benchmarkCount: number;
  };
  members: { total: number };
  datasets: { total: number };
  collections: { total: number };
}

interface GettingStarted {
  hasProject: boolean;
  hasDataset: boolean;
  hasBenchmark: boolean;
}

interface MonitoringProject {
  projectId: string;
  name: string;
  scenarioId?: string;
}

interface RecentProjectSummary {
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
      accessibleProjects,
      modelCollections,
    ] = await Promise.all([
      db.collection("benchmarks").countDocuments(benchmarkFilter),
      db.collection("memberships").countDocuments({ organizationId: orgId, teamId: null }),
      db.collection("goldenDatasets").countDocuments(orgFilter),
      db.collection<{
        _id: ObjectId;
        name?: string;
        status: string;
        projectId?: ObjectId;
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
      new ProjectService(db, orgId).listProjects(teamIdResult, {
        excludeCreatedByUserIds: isSuperadmin ? undefined : superadminUserIds,
        userId: currentUserOid,
      }),
      collectionService.listCollections(teamIdResult, {
        excludeCreatedByUserIds: isSuperadmin ? undefined : superadminUserIds,
        userId: currentUserOid,
      }),
    ]);

    const scenarioProjects = toProjectViews(accessibleProjects);

    const benchmarkService = new BenchmarkService(db, orgId);
    const teamBenchmarks = await benchmarkService.listBenchmarks(teamIdResult);
    const benchmarksByProject: Record<string, ProjectBenchmark[]> = {};
    for (const doc of teamBenchmarks) {
      const projectId = doc.projectId?.toString();
      if (!projectId) continue;
      const ev = benchmarkRecordToProjectBenchmark(
        doc as unknown as Record<string, unknown>,
      );
      (benchmarksByProject[projectId] ??= []).push(ev);
    }

    const projectStats = computeProjectStats(
      scenarioProjects,
      benchmarksByProject,
    );

    const stats: DashboardStats = {
      projects: projectStats,
      members: { total: membersTotal },
      datasets: { total: datasetsTotal },
      collections: { total: modelCollections.length },
    };

    const recentProjects: RecentProjectSummary[] = [...scenarioProjects]
      .sort(
        (a, b) =>
          new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
      )
      .slice(0, 6)
      .map((w) => {
        const evs = benchmarksByProject[w._id] ?? [];
        return {
          id: w._id,
          name: w.name,
          updatedAt: w.updatedAt,
          benchmarkCount: evs.length,
          resumeHref: getProjectResumeUrl(w, evs),
        };
      });

    const gettingStarted: GettingStarted = {
      hasProject: projectStats.total > 0,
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
        projectId?: { toString(): string };
      }>("benchmarks")
      .find({
        organizationId: orgId,
        teamId: teamIdResult,
        "driftWatch.enabled": true,
        approvedModel: { $exists: true },
      })
      .project({ name: 1, scenarioId: 1, projectId: 1 })
      .limit(8)
      .toArray();

    const monitoringProjects: MonitoringProject[] = monitoringEvals.map((e) => ({
      projectId: e.projectId?.toString() ?? "",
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
      recentProjects,
      gettingStarted,
      notifications,
      driftAccess,
      monitoringProjects,
      planUsage,
    });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
