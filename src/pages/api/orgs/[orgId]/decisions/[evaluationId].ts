import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { DecisionHistoryService } from "../../../../../lib/features/evaluations/workflows/runs/decision-history.service";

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

  const evaluationIdParam = params.evaluationId;
  if (!evaluationIdParam || !ObjectId.isValid(evaluationIdParam)) {
    return jsonResponse(
      { error: "Invalid evaluation ID", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new DecisionHistoryService(db, orgId);
    const detail = await service.getDecisionDetail(
      new ObjectId(evaluationIdParam),
    );

    if (!detail) {
      return jsonResponse(
        { error: "Decision not found", code: "NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(detail);
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
