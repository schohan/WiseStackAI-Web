import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { toCustomerBenchmark } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { BenchmarkService } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BenchmarkNotFoundError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkApproveModelError } from "../../../../../../lib/features/benchmarks/workflows/runs/benchmark-governance.schema";
import { DatasetNotFoundError } from "../../../../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import { DatasetNotInProjectError } from "../../../../../../lib/modules/projects/project.schema";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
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

  const { benchmarkId } = params;
  if (!benchmarkId || !ObjectId.isValid(benchmarkId)) {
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

  const unlink = body.datasetId === null || body.unlink === true;
  let linkInput: { datasetId: string; datasetVersion: number } | null = null;

  if (!unlink) {
    const datasetId = body.datasetId;
    const datasetVersion = body.datasetVersion;
    if (
      typeof datasetId !== "string" ||
      !ObjectId.isValid(datasetId) ||
      typeof datasetVersion !== "number"
    ) {
      return jsonResponse(
        {
          error: "datasetId and datasetVersion are required to link",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
    linkInput = { datasetId, datasetVersion };
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const benchmark = await service.linkCanonicalDataset(
      new ObjectId(benchmarkId),
      linkInput,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse({ benchmark: toCustomerBenchmark(benchmark) });
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError || err instanceof DatasetNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (
      err instanceof BenchmarkApproveModelError ||
      err instanceof DatasetNotInProjectError
    ) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
