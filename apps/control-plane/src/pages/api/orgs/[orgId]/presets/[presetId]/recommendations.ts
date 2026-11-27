import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  parseUserId,
} from "../../../../../../lib/middleware";
import { PresetService } from "../../../../../../lib/modules/presets/preset.service";
import { RecommendationService } from "../../../../../../lib/modules/recommendation-engine/recommendation.service";
import {
  RECOMMENDATION_TIERS,
  RecommendationSetNotFoundError,
  type RecommendationTier,
} from "../../../../../../lib/modules/recommendation-engine/recommendation.schema";
import { PresetNotFoundError } from "../../../../../../lib/modules/presets/preset.schema";
import { CostGuardrailWarningError } from "../../../../../../lib/features/finops/workflows/portfolio/cost-guardrail.schema";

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
    "preset.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const { presetId } = params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
      400,
    );
  }

  const actorId = parseUserId(session.user.id);
  if (actorId instanceof Response) return actorId;

  const presetService = new PresetService(db, orgId);
  const preset = await presetService.getPreset(new ObjectId(presetId));
  if (!preset) {
    return jsonResponse(
      { error: "Preset not found", code: "PRESET_NOT_FOUND" },
      404,
    );
  }
  const isCreator = preset.createdBy.equals(actorId);
  if (!isCreator && preset.visibility === "private") {
    return jsonResponse(
      { error: "Preset not found", code: "PRESET_NOT_FOUND" },
      404,
    );
  }

  try {
    const service = new RecommendationService(db, orgId);
    const result = await service.getRecommendations(
      new ObjectId(presetId),
      { headers: request.headers, actorId },
    );
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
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
    "evaluation.run",
  );
  if (permCheck instanceof Response) return permCheck;

  const { presetId } = params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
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

  const tier = body.tier as string;
  if (!tier || !RECOMMENDATION_TIERS.includes(tier as RecommendationTier)) {
    return jsonResponse(
      {
        error: `Invalid tier. Must be one of: ${RECOMMENDATION_TIERS.join(", ")}`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  const guardrailOverrideReason =
    typeof body.guardrailOverrideReason === "string" && body.guardrailOverrideReason.trim().length > 0
      ? body.guardrailOverrideReason.trim()
      : undefined;

  const actorId = parseUserId(session.user.id);
  if (actorId instanceof Response) return actorId;

  const presetService = new PresetService(db, orgId);
  const preset = await presetService.getPreset(new ObjectId(presetId));
  if (!preset) {
    return jsonResponse(
      { error: "Preset not found", code: "PRESET_NOT_FOUND" },
      404,
    );
  }
  const isCreator = preset.createdBy.equals(actorId);
  if (!isCreator && preset.visibility === "private") {
    return jsonResponse(
      { error: "Preset not found", code: "PRESET_NOT_FOUND" },
      404,
    );
  }

  try {
    const service = new RecommendationService(db, orgId);
    const result = await service.selectRecommendation(
      new ObjectId(presetId),
      tier as RecommendationTier,
      { headers: request.headers, actorId },
      guardrailOverrideReason,
    );
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof CostGuardrailWarningError) {
      return jsonResponse(
        {
          error: err.message,
          code: "COST_GUARDRAIL_WARNING",
          policyId: err.policyId,
          warnings: err.warnings,
        },
        409,
      );
    }
    if (err instanceof RecommendationSetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "NOT_FOUND" },
        404,
      );
    }
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
