import { readEvaluationJudgeConfig } from "../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { EvaluationService } from "../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { toCustomerEvaluation } from "../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import {
  EvaluationNotFoundError,
  EvaluationInvalidStateError,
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

  const evalId = params.evaluationId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.getEvaluation(new ObjectId(evalId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    if (!evaluation) {
      return jsonResponse(
        { error: "Evaluation not found", code: "NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(toCustomerEvaluation(evaluation));
  } catch (err) {
    console.error("[evaluations.GET]", err);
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
    "evaluation.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const evalId = params.evaluationId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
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

  const input: import("../../../../../lib/features/evaluations/workflows/runs/evaluation.schema").UpdateEvaluationInput =
    {};
  if (typeof body.name === "string") input.name = body.name.trim();
  if (typeof body.description === "string") input.description = body.description.trim();
  if (typeof body.scenarioId === "string") input.scenarioId = body.scenarioId;
  if (Array.isArray(body.shortlistedModelIds)) {
    input.shortlistedModelIds = body.shortlistedModelIds.map(String);
  }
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
      judge: readEvaluationJudgeConfig(config.judge),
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
      parameters:
        config.parameters && typeof config.parameters === "object"
          ? (config.parameters as Record<string, unknown>)
          : undefined,
    };
  }

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.updateEvaluation(
      new ObjectId(evalId),
      input,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse(toCustomerEvaluation(evaluation));
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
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
    "evaluation.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const evalId = params.evaluationId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.cancelEvaluation(
      new ObjectId(evalId),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(toCustomerEvaluation(evaluation));
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof EvaluationInvalidStateError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_STATE" },
        409,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
