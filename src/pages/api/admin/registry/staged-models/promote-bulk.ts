import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { parseBulkPromoteFiltersFromBody } from "../../../../../lib/admin/registry-staged-filters";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../../lib/middleware";
import { AdminRegistryService } from "../../../../../lib/features/model-registry/workflows/catalog/admin-registry.service";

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

  if (body.confirm !== true) {
    return jsonResponse(
      { error: "confirm: true is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const filters = parseBulkPromoteFiltersFromBody(body);

  try {
    const service = new AdminRegistryService(db);
    const result = await service.promoteStagedModelsBulk(filters, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
    return jsonResponse({ result });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
