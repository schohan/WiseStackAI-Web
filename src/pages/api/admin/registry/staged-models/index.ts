import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { parseStagedModelFiltersFromSearchParams } from "../../../../../lib/admin/registry-staged-filters";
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

export async function GET({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const guard = await requireSuperadminOrNotFound(db, session.user.id);
  if (guard instanceof Response) return guard;

  const url = new URL(request.url);
  const filters = parseStagedModelFiltersFromSearchParams(url);

  try {
    const service = new AdminRegistryService(db);
    const result = await service.listStagedModels(filters);
    return jsonResponse(result);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
