import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../../lib/middleware";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import {
  BenchmarkInvalidStateError,
  BenchmarkNotFoundError,
} from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function POST({ params, request }: APIContext): Promise<Response> {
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
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const action = body.action;
  if (
    action !== "archive" &&
    action !== "restore" &&
    action !== "delete" &&
    action !== "discard" &&
    action !== "copy"
  ) {
    return jsonResponse(
      {
        error: "action must be archive, restore, delete, discard, or copy",
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  const ctx = {
    headers: request.headers,
    actorId: new ObjectId(session.user.id),
  };
  const benchmarkId = new ObjectId(evalId);

  try {
    const service = new BenchmarkService(db, orgId);
    if (action === "copy") {
      const { projectId, runId } = body;
      if (
        typeof projectId !== "string" || !ObjectId.isValid(projectId) ||
        (runId !== undefined && (typeof runId !== "string" || !ObjectId.isValid(runId)))
      ) {
        return jsonResponse({ error: "Invalid project or run ID", code: "VALIDATION_ERROR" }, 400);
      }
      const readCheck = await requirePermission(db, session.user.id, orgId, "benchmark.read");
      if (readCheck instanceof Response) return readCheck;
      const teamId = await resolveTeamIdForRequest(db, request, orgId, session.user.id);
      if (teamId instanceof Response) return teamId;
      const draft = await service.copyBenchmark(
        benchmarkId,
        new ObjectId(projectId),
        teamId,
        typeof runId === "string" ? new ObjectId(runId) : undefined,
        ctx,
      );
      return jsonResponse(toCustomerBenchmark(draft), 201);
    }
    if (action === "delete" || action === "discard") {
      if (action === "discard") {
        await service.discardDraftBenchmark(benchmarkId, ctx);
      } else {
        await service.deleteBenchmark(benchmarkId, ctx);
      }
      return jsonResponse({ deleted: true });
    }
    const benchmark =
      action === "archive"
        ? await service.archiveBenchmark(benchmarkId, ctx)
        : await service.restoreBenchmark(benchmarkId, ctx);
    return jsonResponse(toCustomerBenchmark(benchmark));
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof BenchmarkInvalidStateError) {
      return jsonResponse({ error: err.message, code: "INVALID_STATE" }, 409);
    }
    logger.error({ err }, "[benchmarks.lifecycle] request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
