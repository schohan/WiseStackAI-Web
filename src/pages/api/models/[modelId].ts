import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { ModelRegistryService } from "../../../lib/features/model-registry/workflows/catalog/model-registry.service";
import { ModelNotFoundError } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const { modelId } = params;
  if (!modelId) {
    return jsonResponse(
      { error: "Model ID is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const db = getMongoDb();

  try {
    const service = new ModelRegistryService(db);
    const model = await service.getModelDetail(modelId);
    return jsonResponse({ model });
  } catch (err) {
    if (err instanceof ModelNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "MODEL_NOT_FOUND" },
        404,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
