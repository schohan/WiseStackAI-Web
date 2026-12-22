import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BenchmarkRepository } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.repository";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkApproveModelError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-governance.schema";
import {
  RECOMMENDATION_TIERS,
  type RecommendationTier,
} from "../../../../../../lib/modules/recommendation-engine/recommendation.schema";
import { logger } from "../../../../../../lib/shared/logger";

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
    "project.update",
  );
  if (permCheck instanceof Response) return permCheck;

  const { projectId } = params;
  if (!projectId || !ObjectId.isValid(projectId)) {
    return jsonResponse(
      { error: "Invalid project ID", code: "INVALID_PROJECT_ID" },
      400,
    );
  }

  const projectOid = new ObjectId(projectId);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const evalIdRaw = body.benchmarkId;
  if (typeof evalIdRaw !== "string" || !ObjectId.isValid(evalIdRaw)) {
    return jsonResponse(
      { error: "benchmarkId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const tier = body.tier as string;
  if (!tier || !RECOMMENDATION_TIERS.includes(tier as RecommendationTier)) {
    return jsonResponse(
      {
        error: `tier must be one of: ${RECOMMENDATION_TIERS.join(", ")}`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  const reason =
    typeof body.reason === "string" && body.reason.trim().length > 0
      ? body.reason.trim()
      : undefined;

  try {
    const evalRepo = new BenchmarkRepository(db, orgId);
    const evalService = new BenchmarkService(db, orgId);
    const benchmark = await evalRepo.findById(new ObjectId(evalIdRaw));
    if (
      !benchmark?.projectId ||
      !benchmark.projectId.equals(projectOid)
    ) {
      return jsonResponse(
        { error: "Benchmark is not linked to this project", code: "INVALID_STATE" },
        409,
      );
    }

    const result = await evalService.submitRecommendation(
      new ObjectId(evalIdRaw),
      { tier: tier as RecommendationTier, reason },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse({
      benchmark: toCustomerBenchmark(result.benchmark),
      proposal: result.proposal,
    });
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof BenchmarkApproveModelError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_STATE" },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
