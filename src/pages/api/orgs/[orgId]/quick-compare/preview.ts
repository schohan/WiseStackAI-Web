import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { quickCompareOpenForViewer } from "../../../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-access";
import { ModelScoringService } from "../../../../../lib/features/model-scoring/workflows/scoring/model-scoring.service";
import {
  SCORING_CATEGORIES,
  ScoringProfileValidationError,
} from "../../../../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { logger } from "../../../../../lib/shared/logger";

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
    "quickCompare.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const flags = new SystemConfigService(db);
  const flagEnabled = await flags.isFeatureEnabled(orgId, "enableQuickCompare");
  const enabled = quickCompareOpenForViewer(flagEnabled);
  if (!enabled) {
    return jsonResponse(
      { error: "Quick Compare is not enabled for this organization", code: "FEATURE_DISABLED" },
      403,
    );
  }

  const categoryId = url.searchParams.get("category")?.trim() ?? "";
  if (!categoryId) {
    return jsonResponse(
      {
        error: "Query parameter category is required",
        code: "VALIDATION_ERROR",
        categories: SCORING_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
      },
      400,
    );
  }

  const providers = [
    ...url.searchParams.getAll("provider"),
    ...(url.searchParams.get("providers")?.split(",") ?? []),
  ]
    .map((s) => s.trim())
    .filter(Boolean);

  const topNRaw = url.searchParams.get("topN");
  const topN = topNRaw ? Number(topNRaw) : undefined;

  try {
    const service = new ModelScoringService(db);
    const result = await service.previewTopN({
      categoryId,
      providerSlugs: providers.length ? providers : undefined,
      topN: topN && Number.isFinite(topN) ? topN : undefined,
    });
    return jsonResponse(result);
  } catch (err) {
    if (err instanceof ScoringProfileValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
