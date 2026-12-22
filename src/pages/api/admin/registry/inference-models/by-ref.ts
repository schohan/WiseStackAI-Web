import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../../lib/middleware";
import { AdminRegistryService } from "../../../../../lib/features/model-registry/workflows/catalog/admin-registry.service";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/** Detail lookup by full OpenRouter id (e.g. openai/gpt-4o). */
export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const guard = await requireSuperadminOrNotFound(db, session.user.id);
  if (guard instanceof Response) return guard;

  const url = new URL(request.url);
  const inferenceRef = url.searchParams.get("ref")?.trim() ?? "";
  if (!inferenceRef) {
    return jsonResponse(
      { error: "Query parameter ref is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new AdminRegistryService(db);
    const model = await service.getInferenceModelDetail(inferenceRef);
    if (!model) {
      return jsonResponse(
        { error: "Model not found", code: "MODEL_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse({ model });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
