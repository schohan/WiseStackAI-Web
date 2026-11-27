import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import { toCustomerEvaluation } from "../../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { EvaluationService } from "../../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";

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

  const definitionId = params.evaluationId;
  const runId = params.runId;
  if (
    !definitionId ||
    !ObjectId.isValid(definitionId) ||
    !runId ||
    !ObjectId.isValid(runId)
  ) {
    return jsonResponse(
      { error: "Invalid evaluation or run ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new EvaluationService(db, orgId);
    const run = await service.getEvaluation(new ObjectId(runId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    if (!run) {
      return jsonResponse({ error: "Run not found", code: "NOT_FOUND" }, 404);
    }

    const runDefinitionId =
      run.definitionId?.toString() ??
      (run.kind === "run" ? undefined : run._id.toString());
    if (
      runDefinitionId &&
      runDefinitionId !== definitionId &&
      run._id.toString() !== definitionId
    ) {
      return jsonResponse({ error: "Run not found", code: "NOT_FOUND" }, 404);
    }

    return jsonResponse(toCustomerEvaluation(run));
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
