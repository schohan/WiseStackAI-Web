import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkRecommendationReviewError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-governance.schema";
import { DecisionWithoutBenchmarkError } from "../../../../../../lib/features/benchmarks/workflows/runs/decision-without-benchmark";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * The proposer's own moves on a decision. Needs `benchmark.run`, like proposing.
 * Body: { action: "resubmit", reason } after changes were requested, or { action: "withdraw", note? }.
 */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "benchmark.run");
  if (permCheck instanceof Response) return permCheck;

  const { benchmarkId } = params;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId)) {
    return jsonResponse({ error: "Invalid benchmark ID", code: "VALIDATION_ERROR" }, 400);
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const service = new BenchmarkService(db, orgId);
  const ctx = { headers: request.headers, actorId: new ObjectId(session.user.id) };
  const id = new ObjectId(benchmarkId);
  try {
    if (body.action === "resubmit") {
      if (typeof body.reason !== "string" || !body.reason.trim()) {
        return jsonResponse({ error: "Say what changed before resubmitting", code: "VALIDATION_ERROR" }, 400);
      }
      return jsonResponse({ benchmark: toCustomerBenchmark(await service.resubmitRecommendation(id, { reason: body.reason }, ctx)) });
    }
    if (body.action === "withdraw") {
      const note = typeof body.note === "string" ? body.note : undefined;
      return jsonResponse({ benchmark: toCustomerBenchmark(await service.withdrawRecommendation(id, { note }, ctx)) });
    }
    return jsonResponse({ error: 'action must be "resubmit" or "withdraw"', code: "VALIDATION_ERROR" }, 400);
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    if (err instanceof DecisionWithoutBenchmarkError) return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    if (err instanceof BenchmarkRecommendationReviewError) {
      return jsonResponse({ error: err.message, code: err.code }, err.code === "NOT_PROPOSER" ? 403 : 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
