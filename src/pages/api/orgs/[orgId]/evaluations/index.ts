import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../lib/middleware";
import { toCustomerEvaluation } from "../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { attachCreators } from "../../../../../lib/modules/auth/creator-profiles";
import { ModelMatcherRepository } from "../../../../../lib/features/model-matcher/workflows/matcher/model-matcher.repository";
import { InferenceRegistryService } from "../../../../../lib/features/model-registry/workflows/catalog/inference-registry.service";
import { EvaluationService } from "../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import {
  EvaluationNotFoundError,
  EvaluationLimitError,
  type EvaluationSourceMatch,
  type EvaluationStatus,
} from "../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";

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
    "evaluation.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const presetIdParam =
    url.searchParams.get("presetId") ?? url.searchParams.get("workspaceId");
  const presetId =
    presetIdParam && ObjectId.isValid(presetIdParam)
      ? new ObjectId(presetIdParam)
      : undefined;

  const teamIdResult = presetId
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

  const projectIdParam = url.searchParams.get("projectId");
  const projectId =
    projectIdParam && ObjectId.isValid(projectIdParam)
      ? new ObjectId(projectIdParam)
      : undefined;

  const statusParam = url.searchParams.get("status");
  const validStatuses: EvaluationStatus[] = [
    "draft",
    "active",
    "archived",
    "queued",
    "running",
    "completed",
    "failed",
    "cancelled",
  ];
  const status = validStatuses.includes(statusParam as EvaluationStatus)
    ? (statusParam as EvaluationStatus)
    : undefined;

  const definitionsOnly = url.searchParams.get("includeRuns") !== "true";
  const includeRuns = url.searchParams.get("includeRuns") === "true";
  const archivedOnly = url.searchParams.get("archived") === "true";
  const effectiveStatus = archivedOnly ? "archived" : status;

  try {
    const service = new EvaluationService(db, orgId);
    if (presetId && includeRuns) {
      const grouped = await service.listDefinitionsWithRuns(presetId, {
        archived: archivedOnly,
      });
      const evaluations = grouped.map(({ definition, runs }) => ({
        ...toCustomerEvaluation(definition),
        runs: runs.map((run) => toCustomerEvaluation(run)),
      }));
      return jsonResponse({
        evaluations: await attachCreators(db, evaluations as Record<string, unknown>[]),
      });
    }
    const evaluations = await service.listEvaluations(
      teamId,
      projectId,
      effectiveStatus,
      presetId,
      { definitionsOnly: presetId ? definitionsOnly : false },
    );
    return jsonResponse({
      evaluations: await attachCreators(
        db,
        evaluations.map((row) => toCustomerEvaluation(row) as Record<string, unknown>),
      ),
    });
  } catch {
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
    "evaluation.run",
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

  const presetIdParamBody =
    typeof body.presetId === "string" && ObjectId.isValid(body.presetId)
      ? body.presetId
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

  if (isDraft && !presetIdParamBody) {
    return jsonResponse(
      { error: "presetId is required for draft evaluations", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const config = body.config as Record<string, unknown> | undefined;
    let sourceMatch: EvaluationSourceMatch | undefined;
    let matchedModelIds: string[] | undefined;
    if (body.sourceMatchId !== undefined) {
      if (!isDraft || typeof body.sourceMatchId !== "string" || !ObjectId.isValid(body.sourceMatchId)) {
        return jsonResponse({ error: "Choose a completed match to start an evaluation draft." }, 400);
      }
      const matchPermission = await requirePermission(db, session.user.id, orgId, "modelMatcher.read");
      if (matchPermission instanceof Response) return matchPermission;
      const match = await new ModelMatcherRepository(db, orgId).findById(new ObjectId(body.sourceMatchId));
      if (!match || match.presetId.toString() !== presetIdParamBody || !match.teamId?.equals(teamIdResult)) {
        return jsonResponse({ error: "Match not found in this workspace." }, 404);
      }
      if (match.status !== "completed") {
        return jsonResponse({ error: "Wait for the match to finish before creating an evaluation." }, 409);
      }
      const resolved = await new InferenceRegistryService(db).resolveCatalogModelIds(match.models.map((model) => model.inferenceId));
      matchedModelIds = [...new Set(match.models.flatMap(({ inferenceId }) =>
        resolved.byInferenceId[inferenceId] ? [resolved.byInferenceId[inferenceId]] : []))];
      sourceMatch = {
        matchId: match._id.toString(),
        prompt: match.prompt,
        context: match.context,
        unavailableModels: match.models.filter((model) => !resolved.byInferenceId[model.inferenceId]).map((model) => model.displayName),
      };
    }


    const evaluation = await service.createEvaluation(
      {
        teamId: teamIdResult.toString(),
        projectId:
          body.projectId && typeof body.projectId === "string"
            ? body.projectId
            : undefined,
        name: (body.name as string).trim(),
        description:
          body.description && typeof body.description === "string"
            ? (body.description as string).trim()
            : undefined,
        presetId: presetIdParamBody,
        scenarioId:
          body.scenarioId && typeof body.scenarioId === "string"
            ? body.scenarioId
            : undefined,
        requirements:
          body.requirements && typeof body.requirements === "object"
            ? (body.requirements as import("../../../../../lib/modules/presets/preset.schema").PresetRequirements)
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
        evaluationPreset:
          body.evaluationPreset === "performance" ||
          body.evaluationPreset === "cost" ||
          body.evaluationPreset === "balanced"
            ? body.evaluationPreset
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

    return jsonResponse(toCustomerEvaluation(evaluation), 201);
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof EvaluationLimitError) {
      return jsonResponse(
        { error: err.message, code: "EVALUATION_LIMIT_REACHED" },
        403,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
