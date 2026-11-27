import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
} from "../../../../../../lib/middleware";
import { toCustomerEvaluation } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import {
  EvaluationInvalidStateError,
  EvaluationNotFoundError,
} from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";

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
  const evaluationId = new ObjectId(evalId);

  try {
    const service = new EvaluationService(db, orgId);
    if (action === "copy") {
      const { workspaceId, runId } = body;
      if (
        typeof workspaceId !== "string" || !ObjectId.isValid(workspaceId) ||
        (runId !== undefined && (typeof runId !== "string" || !ObjectId.isValid(runId)))
      ) {
        return jsonResponse({ error: "Invalid workspace or run ID", code: "VALIDATION_ERROR" }, 400);
      }
      const readCheck = await requirePermission(db, session.user.id, orgId, "evaluation.read");
      if (readCheck instanceof Response) return readCheck;
      const teamId = await resolveTeamIdForRequest(db, request, orgId, session.user.id);
      if (teamId instanceof Response) return teamId;
      const draft = await service.copyEvaluation(
        evaluationId,
        new ObjectId(workspaceId),
        teamId,
        typeof runId === "string" ? new ObjectId(runId) : undefined,
        ctx,
      );
      return jsonResponse(toCustomerEvaluation(draft), 201);
    }
    if (action === "delete" || action === "discard") {
      if (action === "discard") {
        await service.discardDraftEvaluation(evaluationId, ctx);
      } else {
        await service.deleteEvaluation(evaluationId, ctx);
      }
      return jsonResponse({ deleted: true });
    }
    const evaluation =
      action === "archive"
        ? await service.archiveEvaluation(evaluationId, ctx)
        : await service.restoreEvaluation(evaluationId, ctx);
    return jsonResponse(toCustomerEvaluation(evaluation));
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof EvaluationInvalidStateError) {
      return jsonResponse({ error: err.message, code: "INVALID_STATE" }, 409);
    }
    console.error("[evaluations.lifecycle]", err);
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
