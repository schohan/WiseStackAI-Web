import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { EvaluationService } from "../../../../../lib/modules/evaluations/evaluation.service";
import {
  EvaluationNotFoundError,
  EvaluationLimitError,
} from "../../../../../lib/modules/evaluations/evaluation.schema";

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

  const teamIdParam = url.searchParams.get("teamId");
  const teamId =
    teamIdParam && ObjectId.isValid(teamIdParam)
      ? new ObjectId(teamIdParam)
      : undefined;

  const projectIdParam = url.searchParams.get("projectId");
  const projectId =
    projectIdParam && ObjectId.isValid(projectIdParam)
      ? new ObjectId(projectIdParam)
      : undefined;

  try {
    const service = new EvaluationService(db, orgId);
    const evaluations = await service.listEvaluations(teamId, projectId);
    return jsonResponse({ evaluations });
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

  if (typeof body.teamId !== "string" || !ObjectId.isValid(body.teamId)) {
    return jsonResponse(
      { error: "teamId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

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
    config.metrics.length === 0 ||
    !config.metrics.every((m: unknown) => typeof m === "string")
  ) {
    return jsonResponse(
      {
        error: "config.metrics must be a non-empty array of strings",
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

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.createEvaluation(
      {
        teamId: body.teamId as string,
        projectId:
          body.projectId && typeof body.projectId === "string"
            ? body.projectId
            : undefined,
        name: (body.name as string).trim(),
        description:
          body.description && typeof body.description === "string"
            ? (body.description as string).trim()
            : undefined,
        presetId:
          body.presetId && typeof body.presetId === "string"
            ? body.presetId
            : undefined,
        datasetId: body.datasetId as string,
        datasetVersion: body.datasetVersion as number,
        modelIds: body.modelIds as string[],
        config: {
          metrics: config.metrics as string[],
          runsPerSample: config.runsPerSample as number,
          temperature:
            typeof config.temperature === "number"
              ? config.temperature
              : undefined,
        },
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(evaluation, 201);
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
