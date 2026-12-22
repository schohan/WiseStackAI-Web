import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import { toCustomerBenchmark } from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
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

  const definitionId = params.benchmarkId;
  const runId = params.runId;
  if (
    !definitionId ||
    !ObjectId.isValid(definitionId) ||
    !runId ||
    !ObjectId.isValid(runId)
  ) {
    return jsonResponse(
      { error: "Invalid benchmark or run ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const run = await service.getBenchmark(new ObjectId(runId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    if (!run) {
      return jsonResponse({ error: "Run not found", code: "NOT_FOUND" }, 404);
    }

    const runDefinitionId =
      run.definitionId?.toString() ??
      (run.kind === "run" ? undefined : run._id.toString());
    if (
      runDefinitionId &&
      runDefinitionId !== definitionId &&
      run._id.toString() !== definitionId
    ) {
      return jsonResponse({ error: "Run not found", code: "NOT_FOUND" }, 404);
    }

    return jsonResponse(toCustomerBenchmark(run));
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
