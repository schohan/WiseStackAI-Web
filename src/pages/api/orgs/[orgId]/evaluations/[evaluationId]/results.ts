import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";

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

  const evalId = params.evaluationId;
  if (!evalId || !ObjectId.isValid(evalId)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const skipParam = url.searchParams.get("skip");
  const limitParam = url.searchParams.get("limit");
  const skip = skipParam ? Math.max(0, parseInt(skipParam, 10) || 0) : 0;
  const limit = limitParam
    ? Math.min(500, Math.max(1, parseInt(limitParam, 10) || 100))
    : 100;

  try {
    const service = new EvaluationService(db, orgId);
    const { results, total } = await service.getResults(
      new ObjectId(evalId),
      skip,
      limit,
    );

    return jsonResponse({ results, total, skip, limit });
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
