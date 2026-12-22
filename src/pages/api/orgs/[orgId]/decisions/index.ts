import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import { DecisionHistoryService } from "../../../../../lib/features/benchmarks/workflows/runs/decision-history.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({
  params,
  request,
  url,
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
    "benchmark.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    url.searchParams.get("teamId"),
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  const limit = Math.min(
    Math.max(parseInt(url.searchParams.get("limit") ?? "20", 10) || 20, 1),
    100,
  );
  const offset = Math.max(
    parseInt(url.searchParams.get("offset") ?? "0", 10) || 0,
    0,
  );

  const fromParam = url.searchParams.get("from");
  const toParam = url.searchParams.get("to");
  const teamId = teamIdResult.toString();
  const search = url.searchParams.get("search") ?? undefined;
  const projectIdParam =
    url.searchParams.get("projectId") ?? url.searchParams.get("projectId");
  const projectId =
    projectIdParam && ObjectId.isValid(projectIdParam) ? projectIdParam : undefined;

  const scenarioId = url.searchParams.get("scenarioId")?.trim().slice(0, 100) || undefined;

  const from = fromParam ? new Date(fromParam) : undefined;
  const to = toParam ? new Date(toParam) : undefined;

  if (from && isNaN(from.getTime())) {
    return jsonResponse(
      { error: "Invalid 'from' date", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (to && isNaN(to.getTime())) {
    return jsonResponse(
      { error: "Invalid 'to' date", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new DecisionHistoryService(db, orgId);
    const result = await service.getDecisionHistory({
      from,
      to,
      teamId: projectId ? undefined : teamId,
      projectId,
      scenarioId,
      search,
      limit,
      offset,
    });
    return jsonResponse(result);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
