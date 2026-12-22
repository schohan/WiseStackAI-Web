import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../lib/middleware";
import { getAiDefaults, setGenerationLimits } from "../../../../lib/modules/ai-defaults/ai-defaults";
import {
  PLATFORM_MODEL_USE_CASES,
  searchEligibleModels,
  setOrgPlatformModel,
} from "../../../../lib/modules/platform-models/platform-models";
import { modelsOutsideOrgAccess } from "../../../../lib/modules/model-access/model-access";
import { ConfigValidationError } from "../../../../lib/modules/system-config/system-config.schema";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

async function authorize(params: APIContext["params"], request: Request) {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const manage = await requirePermission(db, session.user.id, orgId, "org.manage");
  if (manage instanceof Response) return manage;
  return { db, orgId, session };
}

/**
 * The org's AI defaults (models per kind of input, generation limits, balance). Needs org.manage.
 * With `?useCase=…&search=…`, returns models the org may choose for that use case instead.
 */
export async function GET({ params, request, url }: APIContext): Promise<Response> {
  const auth = await authorize(params, request);
  if (auth instanceof Response) return auth;
  const search = url.searchParams.get("search") ?? "";
  try {
    if (search.trim().length >= 2) {
      const modality = PLATFORM_MODEL_USE_CASES.find((useCase) => useCase.id === url.searchParams.get("useCase"))?.modality ?? "text";
      const found = await searchEligibleModels(auth.db, search, modality);
      const outside = new Set(
        (await modelsOutsideOrgAccess(auth.db, auth.orgId, { by: "inferenceId", ids: found.map((model) => model.inferenceId) }))
          .map((model) => model.id),
      );
      return json({ models: found.filter((model) => !outside.has(model.inferenceId)) });
    }
    return json(await getAiDefaults(auth.db, auth.orgId));
  } catch (err) {
    logger.error({ err }, "request failed");
    return json({ error: "Could not load AI defaults", code: "INTERNAL_ERROR" }, 500);
  }
}

/**
 * Body (every field optional): { models: { [useCaseId]: inferenceId | null },
 * maxCreditsPerGeneration: number, monthlyGenerationBudget: number | null }.
 * A null model follows the platform default. Saving with no changes records the defaults as kept.
 */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const auth = await authorize(params, request);
  if (auth instanceof Response) return auth;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return json({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  const ctx = { headers: request.headers, actorId: new ObjectId(auth.session.user.id) };
  try {
    const models = body.models && typeof body.models === "object" ? (body.models as Record<string, unknown>) : {};
    for (const [useCaseId, inferenceId] of Object.entries(models)) {
      if (inferenceId !== null && typeof inferenceId !== "string") {
        throw new ConfigValidationError("Each model must be an inference id or null");
      }
      await setOrgPlatformModel(auth.db, auth.orgId, useCaseId, inferenceId, ctx);
    }
    await setGenerationLimits(
      auth.db,
      auth.orgId,
      { maxCreditsPerGeneration: body.maxCreditsPerGeneration, monthlyGenerationBudget: body.monthlyGenerationBudget },
      ctx,
    );
    return json(await getAiDefaults(auth.db, auth.orgId));
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      return json({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return json({ error: "Could not save AI defaults", code: "INTERNAL_ERROR" }, 500);
  }
}
