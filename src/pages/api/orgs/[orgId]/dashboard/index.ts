import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  resolveTenantContext,
  resolveTeamIdForRequest,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";

import { logger } from "../../../../../lib/shared/logger";
import { buildDashboardNotifications } from "../../../../../lib/dashboard/notifications";
import {
  formatWorkspaceCardSummary,
  getWorkspaceProgress,
} from "../../../../../lib/find/workspace-progress";
import { getDriftAccess } from "../../../../../lib/modules/drift/drift-access";
import { DriftRepository } from "../../../../../lib/modules/drift/drift.repository";
import type { DriftAlertSummary } from "../../../../../lib/modules/drift/drift.schema";
import { ModelCollectionService } from "../../../../../lib/modules/model-collections/model-collection.service";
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
    inProgress: number;
    saved: number;
    monitoring: number;
  };
  members: { total: number };
  datasets: { total: number };
  collections: { total: number };
}

interface GettingStarted {
  hasWorkspace: boolean;
  hasDataset: boolean;
  hasEvaluation: boolean;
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
  stage: string;
  stageLabel: string;
  summary: string;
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

    const currentUserOid = new ObjectId(session.user.id);
    const superadminUserIds = await getSuperadminUserIds(db);
    const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));

    const collectionService = new ModelCollectionService(db, orgId);

    const [
      evaluationsTotal,
      membersTotal,
      datasetsTotal,
      recentEvaluations,
      accessiblePresets,
      modelCollections,
    ] = await Promise.all([
      db.collection("evaluations").countDocuments(orgFilter),
      db.collection("memberships").countDocuments({ organizationId: orgId, teamId: null }),
      db.collection("goldenDatasets").countDocuments(orgFilter),
      db.collection("evaluations")
        .find(orgFilter)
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
    const workspaceStats = computeWorkspaceStats(scenarioWorkspaces);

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
        const progress = getWorkspaceProgress(w);
        return {
          id: w._id,
          name: w.name,
          updatedAt: w.updatedAt,
          stage: progress.stage,
          stageLabel: progress.label,
          summary: formatWorkspaceCardSummary(w),
        };
      });

    const gettingStarted: GettingStarted = {
      hasWorkspace: workspaceStats.total > 0,
      hasDataset: datasetsTotal > 0,
      hasEvaluation: evaluationsTotal > 0,
    };

    const driftAccess = await getDriftAccess(db, orgId);
    let driftNotifications: DriftAlertSummary[] = [];
    if (driftAccess.canConfigureWatch) {
      const driftRepo = new DriftRepository(db, orgId);
      driftNotifications = await driftRepo.listRecentAlerts(5);
    }

    const monitoringPresets = await db
      .collection<{
        _id: { toString(): string };
        name: string;
        scenarioId?: string;
        driftWatch?: { enabled?: boolean };
        validatedSelection?: unknown;
      }>("presets")
      .find({
        organizationId: orgId,
        teamId: teamIdResult,
        scenarioId: { $exists: true, $ne: "" },
        "driftWatch.enabled": true,
        validatedSelection: { $exists: true },
      })
      .project({ name: 1, scenarioId: 1 })
      .limit(8)
      .toArray();

    const monitoringWorkspaces: MonitoringWorkspace[] = monitoringPresets
      .filter((p) => isScenarioWorkspace(p.scenarioId))
      .map((p) => ({
        presetId: p._id.toString(),
        name: p.name,
        scenarioId: p.scenarioId,
      }));

    const notifications = buildDashboardNotifications(
      driftNotifications,
      recentEvaluations,
    );

    return jsonResponse({
      stats,
      recentWorkspaces,
      gettingStarted,
      notifications,
      driftAccess,
      monitoringWorkspaces,
    });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
