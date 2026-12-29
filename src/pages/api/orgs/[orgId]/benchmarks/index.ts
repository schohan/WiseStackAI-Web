import { modelRefusal } from "../../../../../lib/modules/model-access/model-refusal";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import { BenchmarkScenarioNotFoundError } from "../../../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema";
import { toCustomerBenchmark } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark-customer";
import { attachCreators } from "../../../../../lib/modules/auth/creator-profiles";
import { QuickCompareRepository } from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.repository";
import { chosenAnswer } from "../../../../../lib/features/quick-compare/workflows/quick-compare/chosen-answer";
import { InferenceRegistryService } from "../../../../../lib/features/model-registry/workflows/catalog/inference-registry.service";
import { BenchmarkService } from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { findAccessibleProject } from "../../../../../lib/modules/projects/project-access";
import {
  BenchmarkNotFoundError,
  BenchmarkLimitError,
  type BenchmarkSourceMatch,
  type BenchmarkStatus,
} from "../../../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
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

  const projectIdParam =
    url.searchParams.get("projectId") ?? url.searchParams.get("projectId");
  const projectId =
    projectIdParam && ObjectId.isValid(projectIdParam)
      ? new ObjectId(projectIdParam)
      : undefined;

  const teamIdResult = projectId
    ? undefined
    : await resolveTeamIdForRequest(
        db,
        request,
        orgId,
        session.user.id,
        url.searchParams.get("teamId"),
      );
  if (teamIdResult instanceof Response) return teamIdResult;
  const teamId = teamIdResult;

  const statusParam = url.searchParams.get("status");
  const validStatuses: BenchmarkStatus[] = [
    "draft",
    "active",
    "archived",
    "queued",
    "running",
    "completed",
    "failed",
    "cancelled",
  ];
  const status = validStatuses.includes(statusParam as BenchmarkStatus)
    ? (statusParam as BenchmarkStatus)
    : undefined;

  const definitionsOnly = url.searchParams.get("includeRuns") !== "true";
  const includeRuns = url.searchParams.get("includeRuns") === "true";
  const archivedOnly = url.searchParams.get("archived") === "true";
  const effectiveStatus = archivedOnly ? "archived" : status;

  // ?projectIds=a,b&includeRuns=true: several projects' benchmarks as each project's page lists them
  // (definitions with their runs, approvals without a benchmark), for the Projects page.
  const projectIdsParam = url.searchParams.get("projectIds");
  if (projectIdsParam !== null && includeRuns) {
    const raw = [...new Set(projectIdsParam.split(",").map((id) => id.trim()).filter(Boolean))];
    if (raw.length > 200 || raw.some((id) => !ObjectId.isValid(id))) {
      return jsonResponse({ error: "Send up to 200 valid projectIds", code: "VALIDATION_ERROR" }, 400);
    }
    try {
      const service = new BenchmarkService(db, orgId);
      const actorId = new ObjectId(session.user.id);
      const lists = await Promise.all(
        raw.map(async (id) => {
          const project = new ObjectId(id);
          if (!(await findAccessibleProject(db, orgId, actorId, project))) return [];
          const grouped = await service.listDefinitionsWithRuns(project, { archived: false });
          return grouped.map(({ definition, runs }) => ({
            ...toCustomerBenchmark(definition),
            runs: runs.map((run) => toCustomerBenchmark(run)),
          }));
        }),
      );
      return jsonResponse({ benchmarks: lists.flat() });
    } catch (err) {
      logger.error({ err }, "request failed");
      return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
    }
  }

  try {
    const service = new BenchmarkService(db, orgId);
    if (projectId && includeRuns) {
      const grouped = await service.listDefinitionsWithRuns(projectId, {
        archived: archivedOnly,
      });
      const benchmarks = grouped.map(({ definition, runs }) => ({
        ...toCustomerBenchmark(definition),
        runs: runs.map((run) => toCustomerBenchmark(run)),
      }));
      return jsonResponse({
        benchmarks: await attachCreators(db, benchmarks as Record<string, unknown>[]),
      });
    }
    const benchmarks = await service.listBenchmarks(
      teamId,
      effectiveStatus,
      projectId,
      { definitionsOnly: projectId ? definitionsOnly : false },
    );
    return jsonResponse({
      benchmarks: await attachCreators(
        db,
        benchmarks.map((row) => toCustomerBenchmark(row) as unknown as Record<string, unknown>),
      ),
    });
  } catch (err) {
    logger.error({ err }, "request failed");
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const projectIdParamBody =
    typeof body.projectId === "string" && ObjectId.isValid(body.projectId)
      ? body.projectId
      : undefined;

  const bodyTeamId =
    typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;
  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    bodyTeamId,
  );
  if (teamIdResult instanceof Response) return teamIdResult;

  const isDraft = body.draft === true;

  if (!isDraft) {
    if (
      typeof body.datasetId !== "string" ||
      !ObjectId.isValid(body.datasetId)
    ) {
      return jsonResponse(
        {
          error: "datasetId must be a valid ObjectId",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }

    if (typeof body.datasetVersion !== "number" || body.datasetVersion < 1) {
      return jsonResponse(
        {
          error: "datasetVersion must be a positive number",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }

    if (
      !Array.isArray(body.modelIds) ||
      body.modelIds.length === 0 ||
      !body.modelIds.every(
        (id: unknown) => typeof id === "string" && ObjectId.isValid(id),
      )
    ) {
      return jsonResponse(
        {
          error: "modelIds must be a non-empty array of valid ObjectIds",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }

    const config = body.config as Record<string, unknown> | undefined;

    if (!config || typeof config !== "object") {
      return jsonResponse(
        { error: "config is required", code: "VALIDATION_ERROR" },
        400,
      );
    }

    if (
      !Array.isArray(config.metrics) ||
      !config.metrics.every((m: unknown) => typeof m === "string")
    ) {
      return jsonResponse(
        {
          error: "config.metrics must be an array of strings",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }

    if (
      typeof config.runsPerSample !== "number" ||
      config.runsPerSample < 1 ||
      config.runsPerSample > 10
    ) {
      return jsonResponse(
        {
          error: "config.runsPerSample must be between 1 and 10",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
  }

  if (isDraft && !projectIdParamBody) {
    return jsonResponse(
      { error: "projectId is required for draft benchmarks", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new BenchmarkService(db, orgId);
    const config = body.config as Record<string, unknown> | undefined;
    let sourceMatch: BenchmarkSourceMatch | undefined;
    let matchedModelIds: string[] | undefined;
    if (body.sourceMatchId !== undefined) {
      if (!isDraft || typeof body.sourceMatchId !== "string" || !ObjectId.isValid(body.sourceMatchId)) {
        return jsonResponse({ error: "Choose a completed match to start a benchmark draft." }, 400);
      }
      const matchPermission = await requirePermission(db, session.user.id, orgId, "quickCompare.read");
      if (matchPermission instanceof Response) return matchPermission;
      const match = await new QuickCompareRepository(db, orgId).findById(new ObjectId(body.sourceMatchId));
      if (!match || match.projectId.toString() !== projectIdParamBody || !match.teamId?.equals(teamIdResult)) {
        return jsonResponse({ error: "Match not found in this project." }, 404);
      }
      if (match.status !== "completed") {
        return jsonResponse({ error: "Wait for the match to finish before creating a benchmark." }, 409);
      }
      let models = match.models;
      if (body.sourceInferenceIds !== undefined) {
        const wanted = new Set(Array.isArray(body.sourceInferenceIds) ? body.sourceInferenceIds : []);
        const everyModel = [match, ...(match.runs ?? [])].flatMap((run) => run.models);
        models = everyModel.filter((model, index) =>
          wanted.has(model.inferenceId) && everyModel.findIndex((other) => other.inferenceId === model.inferenceId) === index);
        if (wanted.size === 0 || models.length !== wanted.size) {
          return jsonResponse({ error: "Choose models from this comparison.", code: "VALIDATION_ERROR" }, 400);
        }
      }
      const resolved = await new InferenceRegistryService(db).resolveCatalogModelIds(models.map((model) => model.inferenceId));
      // `sourceInferenceIds`: only these models of the comparison, from any of its runs.
      matchedModelIds = [...new Set(models.flatMap(({ inferenceId }) =>
        resolved.byInferenceId[inferenceId] ? [resolved.byInferenceId[inferenceId]] : []))];
      sourceMatch = {
        matchId: match._id.toString(),
        prompt: match.prompt,
        context: match.context,
        unavailableModels: models.filter((model) => !resolved.byInferenceId[model.inferenceId]).map((model) => model.displayName),
        ...(match.attachments?.length
          ? { attachments: match.attachments.map(({ fileId, name, mimeType }) => ({ fileId, name, mimeType })) }
          : {}),
        ...chosenAnswer(match),
      };
    }


    const promptChoice = readPromptChoice(body.promptChoice);
    if (promptChoice === "invalid") {
      return jsonResponse({ error: "promptChoice must be { templateId, version } or null.", code: "VALIDATION_ERROR" }, 400);
    }

    const benchmark = await service.createBenchmark(
      {
        teamId: teamIdResult.toString(),
        promptChoice,
        name: (body.name as string).trim(),
        description:
          body.description && typeof body.description === "string"
            ? (body.description as string).trim()
            : undefined,
        projectId: projectIdParamBody,
        scenarioId:
          body.scenarioId && typeof body.scenarioId === "string"
            ? body.scenarioId
            : undefined,
        requirements:
          body.requirements && typeof body.requirements === "object"
            ? (body.requirements as import("../../../../../lib/modules/projects/project.schema").ProjectRequirements)
            : undefined,
        triggeredByDriftAlertId:
          body.triggeredByDriftAlertId &&
          typeof body.triggeredByDriftAlertId === "string" &&
          ObjectId.isValid(body.triggeredByDriftAlertId as string)
            ? (body.triggeredByDriftAlertId as string)
            : undefined,
        draft: isDraft,
        sourceMatch,
        datasetId: isDraft ? undefined : (body.datasetId as string),
        datasetVersion: isDraft ? undefined : (body.datasetVersion as number),
        modelIds: isDraft
          ? matchedModelIds ?? (Array.isArray(body.modelIds) ? body.modelIds as string[] : [])
          : (body.modelIds as string[]),
        runMode: body.runMode === "sample" ? "sample" : "full",
        benchmarkProject:
          body.benchmarkProject === "performance" ||
          body.benchmarkProject === "cost" ||
          body.benchmarkProject === "balanced"
            ? body.benchmarkProject
            : "balanced",
        options:
          body.options && typeof body.options === "object"
            ? {
                enableConfidenceScoring:
                  (body.options as Record<string, unknown>).enableConfidenceScoring ===
                  true,
                trackLatencyBreakdown:
                  (body.options as Record<string, unknown>).trackLatencyBreakdown !==
                  false,
                storeRawOutputs:
                  (body.options as Record<string, unknown>).storeRawOutputs !== false,
              }
            : undefined,
        config: isDraft
          ? undefined
          : {
              metrics: config!.metrics as string[],
              runsPerSample: config!.runsPerSample as number,
              temperature:
                typeof config!.temperature === "number"
                  ? config!.temperature
                  : undefined,
              inferenceSettings:
                config!.inferenceSettings && typeof config!.inferenceSettings === "object"
                  ? (config!.inferenceSettings as Record<string, unknown>)
                  : undefined,
            },
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(toCustomerBenchmark(benchmark), 201);
  } catch (err) {
    const refusal = modelRefusal(err);
    if (refusal) return jsonResponse(refusal, 400);
    if (err instanceof BenchmarkNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof BenchmarkLimitError) {
      return jsonResponse(
        { error: err.message, code: "BENCHMARK_LIMIT_REACHED" },
        403,
      );
    }
    if (err instanceof BenchmarkScenarioNotFoundError || err instanceof BenchmarkPromptChoiceError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
