import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { logger } from "../../../../../../../lib/shared/logger";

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

  const evalId = params.benchmarkId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid benchmark ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const recommendations = await service.getRecommendations(new ObjectId(evalId));
    if (!recommendations) {
      return jsonResponse(
        { error: "Recommendations not found", code: "NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(recommendations);
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) {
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
