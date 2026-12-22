import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { logger } from "../../../../../../lib/shared/logger";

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

  const evalId = params.benchmarkId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid benchmark ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const skipParam = url.searchParams.get("skip");
  const limitParam = url.searchParams.get("limit");
  const skip = skipParam ? Math.max(0, parseInt(skipParam, 10) || 0) : 0;
  const limit = limitParam
    ? Math.min(500, Math.max(1, parseInt(limitParam, 10) || 100))
    : 100;
  const modelId = url.searchParams.get("modelId");
  if (modelId && !ObjectId.isValid(modelId)) {
    return jsonResponse({ error: "Invalid model ID", code: "VALIDATION_ERROR" }, 400);
  }
  const scoreMetric = url.searchParams.get("scoreMetric") ?? undefined;
  const minScoreParam = url.searchParams.get("minScore");
  const minScore = minScoreParam == null ? undefined : Number(minScoreParam);
  const metadataKey = url.searchParams.get("metadataKey") ?? undefined;
  const status = url.searchParams.get("status") ?? undefined;
  if (
    (scoreMetric && !isSafeFieldPath(scoreMetric)) ||
    (metadataKey && !isSafeFieldPath(metadataKey)) ||
    (minScoreParam != null && !Number.isFinite(minScore)) ||
    (minScoreParam != null && !scoreMetric) ||
    (metadataKey && url.searchParams.get("metadataValue") == null) ||
    (status && !["succeeded", "failed", "cancelled"].includes(status))
  ) {
    return jsonResponse({ error: "Invalid result filter", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const { results, total } = await service.getResults(
      new ObjectId(evalId),
      skip,
      limit,
      {
        ...(modelId ? { modelId: new ObjectId(modelId) } : {}),
        ...(url.searchParams.getAll("tag").length ? { tags: url.searchParams.getAll("tag") } : {}),
        ...(metadataKey ? {
          metadataKey,
          metadataValue: url.searchParams.get("metadataValue") ?? undefined,
        } : {}),
        ...(scoreMetric ? { scoreMetric } : {}),
        ...(minScore !== undefined ? { minScore } : {}),
        ...(status ? { status: status as "succeeded" | "failed" | "cancelled" } : {}),
      },
    );

    return jsonResponse({ results, total, skip, limit });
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

function isSafeFieldPath(value: string): boolean {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/.test(value);
}
