import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../../../lib/middleware";
import { AdminRegistryService, PromotionReviewConflictError } from "../../../../../../lib/features/model-registry/workflows/catalog/admin-registry.service";
import { ModelNotFoundError } from "../../../../../../lib/features/model-registry/workflows/catalog/model-registry.schema";
import { logger } from "../../../../../../lib/shared/logger";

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
  const guard = await requireSuperadminOrNotFound(db, session.user.id);
  if (guard instanceof Response) return guard;

  const { stagedModelId } = params;
  if (!stagedModelId) {
    return jsonResponse(
      { error: "Staged model ID is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const body = await request.json().catch(() => null);
  const expectedRevision = typeof body?.revision === "string" ? body.revision : undefined;
  try {
    const service = new AdminRegistryService(db);
    const result = await service.promoteStagedModel(stagedModelId, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    }, { expectedRevision });
    return jsonResponse({ result });
  } catch (err) {
    if (err instanceof PromotionReviewConflictError) {
      return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
    }
    if (err instanceof ModelNotFoundError) {
      return jsonResponse({ error: err.message, code: "MODEL_NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
