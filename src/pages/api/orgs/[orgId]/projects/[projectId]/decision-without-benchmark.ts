import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { DecisionWithoutBenchmarkError } from "../../../../../../lib/features/benchmarks/workflows/runs/decision-without-benchmark";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { CostGuardrailWarningError } from "../../../../../../lib/features/finops/workflows/portfolio/cost-guardrail.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/**
 * Submits a Quick Compare model for approval without a benchmark.
 * Body: { quickCompareId, inferenceId, reason, guardrailOverrideReason? }.
 */
export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  // Same permission as submitting a benchmark recommendation.
  const permCheck = await requirePermission(db, session.user.id, orgId, "benchmark.run");
  if (permCheck instanceof Response) return permCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const { projectId } = params;
  if (!projectId || !ObjectId.isValid(projectId) || typeof body.quickCompareId !== "string" || !ObjectId.isValid(body.quickCompareId)) {
    return jsonResponse({ error: "A project and a Quick Compare are required", code: "VALIDATION_ERROR" }, 400);
  }
  if (typeof body.inferenceId !== "string" || !body.inferenceId.trim()) {
    return jsonResponse({ error: "Pick a model", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const benchmark = await new BenchmarkService(db, orgId).proposeWithoutBenchmark(
      {
        projectId: new ObjectId(projectId),
        quickCompareId: new ObjectId(body.quickCompareId),
        inferenceId: body.inferenceId,
        reason: typeof body.reason === "string" ? body.reason : "",
        guardrailOverrideReason: typeof body.guardrailOverrideReason === "string" ? body.guardrailOverrideReason : undefined,
      },
      { headers: request.headers, actorId: new ObjectId(session.user.id) },
    );
    return jsonResponse({ benchmark: toCustomerBenchmark(benchmark) }, 201);
  } catch (err) {
    if (err instanceof DecisionWithoutBenchmarkError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    if (err instanceof CostGuardrailWarningError) {
      return jsonResponse({ error: err.message, code: "COST_GUARDRAIL_WARNING", policyId: err.policyId, warnings: err.warnings }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
