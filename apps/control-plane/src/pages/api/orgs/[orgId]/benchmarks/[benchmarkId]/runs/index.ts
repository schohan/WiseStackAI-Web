import { readBenchmarkJudgeConfig } from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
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
import {
  BenchmarkNotFoundError,
  BenchmarkInvalidStateError,
  BenchmarkLimitError,
} from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { InsufficientCreditsError } from "../../../../../../../lib/features/billing/workflows/accounts/billing.schema";
import { benchmarkRunClientError } from "../../../../../../../lib/features/benchmarks/workflows/runs/benchmark-run-error";
import { BenchmarkBackendError } from "../../../../../../../lib/modules/benchmark-backend-client";
import { logger } from "../../../../../../../lib/shared/logger";
import { ModelsOutsideProjectRequirementsError } from "../../../../../../../lib/modules/projects/project-model-filter";
import { normalizeCaseLimit, readRunProfile } from "../../../../../../../lib/features/benchmarks/workflows/runs/run-profile";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function serializeBenchmark(doc: Record<string, unknown>) {
  return JSON.parse(
    JSON.stringify(toCustomerBenchmark(doc), (_key, value) => {
      if (value instanceof ObjectId) return value.toString();
      return value;
    }),
  );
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
  if (!definitionId || !ObjectId.isValid(definitionId)) {
    return jsonResponse(
      { error: "Invalid benchmark ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const runs = await service.listRunsForDefinition(new ObjectId(definitionId));
    return jsonResponse({
      runs: runs.map((run) =>
        serializeBenchmark(run as unknown as Record<string, unknown>),
      ),
    });
  } catch (err) {
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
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

  const definitionId = params.benchmarkId;
  if (!definitionId || !ObjectId.isValid(definitionId)) {
    return jsonResponse(
      { error: "Invalid benchmark ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    if (text.trim()) {
      body = JSON.parse(text) as Record<string, unknown>;
    }
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const config = body.config as Record<string, unknown> | undefined;
  let parsedConfig: import("../../../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema").BenchmarkConfig | undefined;
  if (config) {
    if (
      !Array.isArray(config.metrics) ||
      !config.metrics.every((m: unknown) => typeof m === "string")
    ) {
      return jsonResponse(
        { error: "config.metrics must be an array of strings", code: "VALIDATION_ERROR" },
        400,
      );
    }
    parsedConfig = {
      metrics: config.metrics as string[],
      runsPerSample:
        typeof config.runsPerSample === "number" ? config.runsPerSample : 1,
      inferenceSettings: config.inferenceSettings && typeof config.inferenceSettings === "object" &&
        !Array.isArray(config.inferenceSettings)
        ? config.inferenceSettings as Record<string, unknown>
        : undefined,
      judge: readBenchmarkJudgeConfig(config.judge),
      temperature:
        typeof config.temperature === "number" ? config.temperature : undefined,
      seed: typeof config.seed === "number" ? config.seed : undefined,
      concurrency:
        typeof config.concurrency === "number" ? config.concurrency : undefined,
      budget:
        config.budget && typeof config.budget === "object"
          ? {
              maxCostUsd:
                typeof (config.budget as Record<string, unknown>).maxCostUsd === "number"
                  ? (config.budget as Record<string, number>).maxCostUsd
                  : undefined,
              maxTokens:
                typeof (config.budget as Record<string, unknown>).maxTokens === "number"
                  ? (config.budget as Record<string, number>).maxTokens
                  : undefined,
            }
          : undefined,
      timeoutSeconds:
        typeof config.timeoutSeconds === "number" ? config.timeoutSeconds : undefined,
      maxRetries:
        typeof config.maxRetries === "number" ? config.maxRetries : undefined,
      caseLimit: normalizeCaseLimit(config.caseLimit),
      runProfile: readRunProfile(config.runProfile),
      parameters:
        config.parameters && typeof config.parameters === "object"
          ? (config.parameters as Record<string, unknown>)
          : undefined,
    };
  }

  const trigger =
    body.trigger === "manual_rerun" ||
    body.trigger === "drift" ||
    body.trigger === "initial"
      ? body.trigger
      : undefined;
  const idempotencyKey = request.headers.get("idempotency-key")?.trim();
  if (idempotencyKey && (idempotencyKey.length > 128 || !/^[A-Za-z0-9._:-]+$/.test(idempotencyKey))) {
    return jsonResponse(
      { error: "Idempotency-Key must be 1-128 URL-safe characters", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const run = await service.createRunForDefinition(
      new ObjectId(definitionId),
      {
        trigger,
        config: parsedConfig,
        triggeredByDriftAlertId:
          typeof body.triggeredByDriftAlertId === "string" &&
          ObjectId.isValid(body.triggeredByDriftAlertId)
            ? body.triggeredByDriftAlertId
            : undefined,
        idempotencyKey: idempotencyKey || undefined,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(
      serializeBenchmark(run as unknown as Record<string, unknown>),
      202,
    );
  } catch (err) {
    if (err instanceof ModelsOutsideProjectRequirementsError) {
      return jsonResponse({ error: err.message, code: "MODELS_OUTSIDE_PROJECT_REQUIREMENTS" }, 400);
    }
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof BenchmarkInvalidStateError) {
      return jsonResponse({ error: err.message, code: "INVALID_STATE" }, 409);
    }
    if (err instanceof BenchmarkLimitError) {
      return jsonResponse({ error: err.message, code: "BENCHMARK_LIMIT_REACHED" }, 403);
    }
    if (err instanceof InsufficientCreditsError || err instanceof BenchmarkBackendError) {
      if (!(err instanceof InsufficientCreditsError)) {
        logger.error(
          {
            err: err.message,
            backendStatus: err.statusCode,
            code: err.code,
            orgId: orgId.toString(),
            benchmarkId: definitionId,
          },
          "benchmark run failed",
        );
      }
      const clientError = benchmarkRunClientError(err);
      return jsonResponse(clientError.body, clientError.status);
    }
    logger.error(
      { err, orgId: orgId.toString(), benchmarkId: definitionId },
      "benchmark run failed",
    );
    const clientError = benchmarkRunClientError(err);
    return jsonResponse(clientError.body, clientError.status);
  }
}
