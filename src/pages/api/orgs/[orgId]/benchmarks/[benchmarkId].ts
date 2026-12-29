import { modelRefusal } from "../../../../../lib/modules/model-access/model-refusal";
import { readBenchmarkJudgeConfig } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { BenchmarkService } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { toCustomerBenchmark } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import {
  BenchmarkNotFoundError,
  BenchmarkInvalidStateError,
} from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import { BenchmarkScenarioNotFoundError } from "../../../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema";
import { getPassMark } from "../../../../../lib/modules/projects/project-pass-mark";
import { DatasetNotInProjectError } from "../../../../../lib/modules/projects/project.schema";
import { normalizeCaseLimit, readRunProfile } from "../../../../../lib/features/benchmarks/workflows/runs/run-profile";
import { BenchmarkPromptChoiceError, readPromptChoice } from "../../../../../lib/features/benchmarks/workflows/runs/prompt-choice";
import { logger } from "../../../../../lib/shared/logger";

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
    const benchmark = await service.getBenchmark(new ObjectId(evalId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    if (!benchmark) {
      return jsonResponse(
        { error: "Benchmark not found", code: "NOT_FOUND" },
        404,
      );
    }

    const [driftWatch, passMark] = await Promise.all([
      service.approvalWatch(benchmark),
      getPassMark(db, orgId, benchmark.projectId),
    ]);
    return jsonResponse(toCustomerBenchmark({ ...benchmark, driftWatch, passMark }));
  } catch (err) {
    logger.error({ err }, "[benchmarks.GET] request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function PUT({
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

  const input: import("../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema").UpdateBenchmarkInput =
    {};
  if (typeof body.name === "string") input.name = body.name.trim();
  if (typeof body.description === "string") input.description = body.description.trim();
  if (typeof body.scenarioId === "string") input.scenarioId = body.scenarioId;
  if (body.requirements !== undefined) {
    const limits = readBenchmarkLimits(body.requirements);
    if (!limits) {
      return jsonResponse(
        { error: "Limits must be positive numbers.", code: "INVALID_REQUIREMENTS" },
        400,
      );
    }
    input.requirements = limits;
  }
  if (Array.isArray(body.shortlistedModelIds)) {
    input.shortlistedModelIds = body.shortlistedModelIds.map(String);
  }
  const promptChoice = readPromptChoice(body.promptChoice);
  if (promptChoice === "invalid") {
    return jsonResponse({ error: "promptChoice must be { templateId, version } or null.", code: "VALIDATION_ERROR" }, 400);
  }
  if (promptChoice !== undefined) input.promptChoice = promptChoice;
  if (Array.isArray(body.modelIds)) {
    input.modelIds = body.modelIds.map(String);
  }
  if (typeof body.datasetId === "string" && ObjectId.isValid(body.datasetId)) {
    input.datasetId = body.datasetId;
  }
  if (typeof body.datasetVersion === "number") {
    input.datasetVersion = body.datasetVersion;
  }
  const config = (body.defaultConfig ?? body.config) as Record<string, unknown> | undefined;
  if (config && Array.isArray(config.metrics)) {
    input.defaultConfig = {
      metrics: config.metrics.map(String),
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
          ? (config.budget as { maxCostUsd?: number; maxTokens?: number })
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

  try {
    const service = new BenchmarkService(db, orgId);
    const benchmark = await service.updateBenchmark(
      new ObjectId(evalId),
      input,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse(toCustomerBenchmark(benchmark));
  } catch (err) {
    const refusal = modelRefusal(err);
    if (refusal) return jsonResponse(refusal, 400);
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof BenchmarkScenarioNotFoundError || err instanceof DatasetNotInProjectError || err instanceof BenchmarkPromptChoiceError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    if (err instanceof BenchmarkInvalidStateError) {
      return jsonResponse({ error: err.message, code: "INVALID_STATE" }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function DELETE({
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

  try {
    const service = new BenchmarkService(db, orgId);
    const benchmark = await service.cancelBenchmark(
      new ObjectId(evalId),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(toCustomerBenchmark(benchmark));
  } catch (err) {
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
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

/**
 * The run step's limits. maxAvgLatencyMs null clears it; maxBudget replaces the stored budget whole,
 * so an empty object clears it. Returns null when a value is not a positive number.
 */
function readBenchmarkLimits(
  raw: unknown,
): { maxAvgLatencyMs?: number | null; maxBudget?: { perRequestUsd?: number; monthlyUsd?: number } } | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const positive = (value: unknown) => typeof value === "number" && Number.isFinite(value) && value > 0;
  const limits: { maxAvgLatencyMs?: number | null; maxBudget?: { perRequestUsd?: number; monthlyUsd?: number } } = {};
  if (record.maxAvgLatencyMs !== undefined) {
    if (record.maxAvgLatencyMs !== null && !positive(record.maxAvgLatencyMs)) return null;
    limits.maxAvgLatencyMs = record.maxAvgLatencyMs as number | null;
  }
  if (record.maxBudget !== undefined) {
    if (!record.maxBudget || typeof record.maxBudget !== "object" || Array.isArray(record.maxBudget)) return null;
    const budget = record.maxBudget as Record<string, unknown>;
    limits.maxBudget = {};
    for (const key of ["perRequestUsd", "monthlyUsd"] as const) {
      if (budget[key] === undefined || budget[key] === null) continue;
      if (!positive(budget[key])) return null;
      limits.maxBudget[key] = budget[key] as number;
    }
  }
  return limits;
}
