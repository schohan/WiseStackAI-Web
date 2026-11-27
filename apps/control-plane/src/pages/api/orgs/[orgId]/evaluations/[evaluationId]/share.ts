import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import {
  EvaluationNotFoundError,
  EvaluationInvalidStateError,
} from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";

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
    const sharedWith = await service.getSharedWith(new ObjectId(evalId));
    return jsonResponse({ sharedWith });
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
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

  let body: { userIds?: unknown };
  try {
    body = (await request.json()) as { userIds?: unknown };
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const { userIds } = body;
  if (
    !Array.isArray(userIds) ||
    userIds.length === 0 ||
    !userIds.every((id) => typeof id === "string" && ObjectId.isValid(id))
  ) {
    return jsonResponse(
      {
        error: "userIds must be a non-empty array of valid ObjectId strings",
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const ctx = {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    };

    const sharedWith = await service.shareEvaluation(
      new ObjectId(evalId),
      userIds as string[],
      ctx,
    );

    return jsonResponse({ sharedWith });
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
    if (err instanceof Error && err.message.includes("not active members")) {
      return jsonResponse(
        { error: err.message, code: "VALIDATION_ERROR" },
        400,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
