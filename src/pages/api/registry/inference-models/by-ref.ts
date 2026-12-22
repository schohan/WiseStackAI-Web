import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth } from "../../../../lib/middleware";
import { InferenceRegistryService } from "../../../../lib/features/model-registry/workflows/catalog/inference-registry.service";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Detail lookup by full OpenRouter id (e.g. ai21/jamba-large-1.7).
 * Uses query param so `/` in the id is never split across path segments.
 */
export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const url = new URL(request.url);
  let modelRef = url.searchParams.get("ref")?.trim() ?? "";
  if (!modelRef) {
    return jsonResponse(
      { error: "Query parameter ref is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const db = getMongoDb();

  try {
    const service = new InferenceRegistryService(db);
    const model = await service.getInferenceRegistryDetail(modelRef);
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
