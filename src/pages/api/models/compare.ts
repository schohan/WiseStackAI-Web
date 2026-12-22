import type { APIContext } from "astro";
import { getMongoDb } from "../../../lib/db-config";
import { requireAuth } from "../../../lib/middleware";
import { ModelRegistryService } from "../../../lib/features/model-registry/workflows/catalog/model-registry.service";
import { logger } from "../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const url = new URL(request.url);
  const idsParam = url.searchParams.get("ids");

  if (!idsParam) {
    return jsonResponse(
      { error: "ids query parameter is required (comma-separated)", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const ids = idsParam.split(",").map((id) => id.trim()).filter(Boolean);

  if (ids.length < 2) {
    return jsonResponse(
      { error: "At least 2 model IDs are required for comparison", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (ids.length > 10) {
    return jsonResponse(
      { error: "Maximum 10 models can be compared at once", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const db = getMongoDb();

  try {
    const service = new ModelRegistryService(db);
    const models = await service.compareModels(ids);
    return jsonResponse({ models });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
