import type { APIContext } from "astro";
import { getMongoDb } from "../../../../../lib/db-config";
import { parseBulkPromoteFiltersFromBody } from "../../../../../lib/admin/registry-staged-filters";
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

export async function POST({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const guard = await requireSuperadminOrNotFound(db, session.user.id);
  if (guard instanceof Response) return guard;

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const filters = parseBulkPromoteFiltersFromBody(body);

  try {
    const service = new AdminRegistryService(db);
    const preview = await service.previewBulkPromote(filters);
    return jsonResponse({ preview });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
