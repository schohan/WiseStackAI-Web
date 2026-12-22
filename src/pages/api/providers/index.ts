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

  const db = getMongoDb();

  try {
    const service = new ModelRegistryService(db);
    const providers = await service.listProviders();
    return jsonResponse({ providers });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
