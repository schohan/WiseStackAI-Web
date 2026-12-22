import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { BenchmarkScenarioService } from "../../../../../lib/modules/benchmark-scenarios/benchmark-scenario.service";
import { BenchmarkScenarioNotFoundError } from "../../../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema";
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

  const scenarioId = params.scenarioId;
  if (!scenarioId) {
    return jsonResponse(
      { error: "Scenario ID is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkScenarioService(db);
    const scenario = await service.getScenario(scenarioId);
    return jsonResponse(scenario);
  } catch (err) {
    if (err instanceof BenchmarkScenarioNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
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
