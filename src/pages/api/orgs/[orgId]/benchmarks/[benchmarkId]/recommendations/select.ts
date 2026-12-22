import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import {
  BenchmarkInvalidStateError,
  BenchmarkNotFoundError,
} from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import type { RecommendationTier } from "../../../../../../../lib/modules/recommendation-engine/recommendation.schema";
import { CostGuardrailWarningError } from "../../../../../../../lib/features/finops/workflows/portfolio/cost-guardrail.schema";
import { logger } from "../../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({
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
    "benchmark.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const evalId = params.benchmarkId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid benchmark ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const tier = body.tier;
  if (tier !== "performance" && tier !== "budget" && tier !== "balanced") {
    return jsonResponse(
      { error: "tier must be performance, budget, or balanced", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const benchmark = await service.selectRecommendation(
      new ObjectId(evalId),
      tier as RecommendationTier,
      typeof body.reason === "string" ? body.reason.trim() : undefined,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
      false,
      typeof body.guardrailOverrideReason === "string"
        ? body.guardrailOverrideReason.trim()
        : undefined,
    );
    return jsonResponse(benchmark.recommendations);
  } catch (err) {
    if (err instanceof CostGuardrailWarningError) {
      return jsonResponse(
        {
          error: err.message,
          code: "COST_GUARDRAIL_WARNING",
          policyId: err.policyId,
          warnings: err.warnings,
        },
        409,
      );
    }
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof BenchmarkInvalidStateError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_STATE" },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: err instanceof Error ? err.message : "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
