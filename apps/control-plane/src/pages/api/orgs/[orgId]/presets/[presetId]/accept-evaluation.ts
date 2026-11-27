import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { EvaluationRepository } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.repository";
import { toCustomerEvaluation } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-customer";
import { EvaluationService } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EvaluationNotFoundError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation.schema";
import { EvaluationAcceptChampionError } from "../../../../../../lib/features/evaluations/workflows/runs/evaluation-governance.schema";
import {
  RECOMMENDATION_TIERS,
  type RecommendationTier,
} from "../../../../../../lib/modules/recommendation-engine/recommendation.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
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
    "preset.update",
  );
  if (permCheck instanceof Response) return permCheck;

  const { presetId } = params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
      400,
    );
  }

  const presetOid = new ObjectId(presetId);

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const evalIdRaw = body.evaluationId;
  if (typeof evalIdRaw !== "string" || !ObjectId.isValid(evalIdRaw)) {
    return jsonResponse(
      { error: "evaluationId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const tier = body.tier as string;
  if (!tier || !RECOMMENDATION_TIERS.includes(tier as RecommendationTier)) {
    return jsonResponse(
      {
        error: `tier must be one of: ${RECOMMENDATION_TIERS.join(", ")}`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  const reason =
    typeof body.reason === "string" && body.reason.trim().length > 0
      ? body.reason.trim()
      : undefined;

  try {
    const evalRepo = new EvaluationRepository(db, orgId);
    const evalService = new EvaluationService(db, orgId);
    const evaluation = await evalRepo.findById(new ObjectId(evalIdRaw));
    if (
      !evaluation?.presetId ||
      !evaluation.presetId.equals(presetOid)
    ) {
      return jsonResponse(
        { error: "Evaluation is not linked to this workspace", code: "INVALID_STATE" },
        409,
      );
    }

    const result = await evalService.acceptChampion(
      new ObjectId(evalIdRaw),
      { tier: tier as RecommendationTier, reason },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse({
      evaluation: toCustomerEvaluation(result.evaluation),
      suggestLinkCanonicalDataset: result.suggestLinkCanonicalDataset,
      linkCanonicalDatasetHint: result.linkCanonicalDatasetHint,
    });
  } catch (err) {
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof EvaluationAcceptChampionError) {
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
