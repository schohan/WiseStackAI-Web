import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { PresetService } from "../../../../../../lib/modules/presets/preset.service";
import {
  PresetNotFoundError,
  PresetAcceptEvaluationError,
} from "../../../../../../lib/modules/presets/preset.schema";
import { EvaluationNotFoundError } from "../../../../../../lib/modules/evaluations/evaluation.schema";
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
    const service = new PresetService(db, orgId);
    const existing = await service.getPreset(presetOid);
    if (existing) {
      const superadminUserIds = await getSuperadminUserIds(db);
      const currentUserOid = new ObjectId(session.user.id);
      const isSuperadmin = superadminUserIds.some((id) =>
        id.equals(currentUserOid),
      );
      const createdBySuperadmin = superadminUserIds.some((id) =>
        id.equals(existing.createdBy),
      );
      if (!isSuperadmin && createdBySuperadmin) {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
      const isCreator = existing.createdBy.equals(currentUserOid);
      if (!isCreator && existing.visibility === "private") {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
    }

    const result = await service.acceptEvaluation(
      presetOid,
      {
        evaluationId: new ObjectId(evalIdRaw),
        tier: tier as RecommendationTier,
        reason,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(result);
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof EvaluationNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof PresetAcceptEvaluationError) {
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
