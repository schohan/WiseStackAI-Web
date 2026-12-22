import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { parseBulkPromoteFiltersFromBody } from "../../../../../lib/admin/registry-staged-filters";
import { requireAuth, requireSuperadminOrNotFound } from "../../../../../lib/middleware";
import { AdminRegistryService, PromotionReviewConflictError } from "../../../../../lib/features/model-registry/workflows/catalog/admin-registry.service";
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

  if (body.confirm !== true) {
    return jsonResponse(
      { error: "confirm: true is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  let revisions: Record<string, string> | undefined;
  if (body.revisions !== undefined) {
    if (!body.revisions || typeof body.revisions !== "object" || Array.isArray(body.revisions) ||
        !Object.entries(body.revisions).every(([id, revision]) =>
          ObjectId.isValid(id) && typeof revision === "string" && /^[a-f0-9]{64}$/.test(revision),
        )) {
      return jsonResponse({ error: "Invalid promotion preview", code: "VALIDATION_ERROR" }, 400);
    }
    revisions = body.revisions as Record<string, string>;
  }
  const filters = parseBulkPromoteFiltersFromBody(body);

  try {
    const service = new AdminRegistryService(db);
    const result = await service.promoteStagedModelsBulk(filters, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    }, revisions);
    return jsonResponse({ result });
  } catch (err) {
    if (err instanceof PromotionReviewConflictError) {
      return jsonResponse({ error: err.message, code: "CONFLICT" }, 409);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
