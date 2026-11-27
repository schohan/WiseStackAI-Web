import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { toCustomerEvaluation } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import {
  EvaluationDriftWatchError,
  type DriftWatchType,
} from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-governance.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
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

  const { evaluationId } = params;
  if (!evaluationId || !ObjectId.isValid(evaluationId)) {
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

  if (typeof body.enabled !== "boolean") {
    return jsonResponse(
      { error: "enabled must be a boolean", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const types = Array.isArray(body.types)
    ? (body.types as unknown[]).map(String)
    : undefined;

  try {
    const service = new EvaluationService(db, orgId);
    const evaluation = await service.setDriftWatch(
      new ObjectId(evaluationId),
      {
        enabled: body.enabled,
        types: types as DriftWatchType[] | undefined,
        functionalRecheck: typeof body.functionalRecheck === "boolean" ? body.functionalRecheck : undefined,
        maxChallengers: body.maxChallengers === undefined ? undefined : Number(body.maxChallengers),
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse({ evaluation: toCustomerEvaluation(evaluation) });
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse({ error: err.message, code: "NOT_FOUND" }, 404);
    }
    if (err instanceof EvaluationDriftWatchError) {
      const code = err.message.includes("add-on")
        ? "UPGRADE_REQUIRED"
        : "VALIDATION_ERROR";
      return jsonResponse(
        { error: err.message, code },
        code === "UPGRADE_REQUIRED" ? 403 : 400,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
