import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { ModelScoringService } from "../../../../../lib/features/model-scoring/workflows/scoring/model-scoring.service";
import { isScoringListSortField, ScoringProfileValidationError } from "../../../../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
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
  const guard = await requireSuperadmin(db, session.user.id);
  if (guard instanceof Response) return guard;

  const url = new URL(request.url);
  const sort = url.searchParams.get("sort");
  const order = url.searchParams.get("order");
  const service = new ModelScoringService(db);
  const result = await service.listModels({
    search: url.searchParams.get("q") ?? undefined,
    category: url.searchParams.get("category") ?? undefined,
    provider: url.searchParams.get("provider") ?? undefined,
    status: url.searchParams.get("status") ?? undefined,
    sort: isScoringListSortField(sort) ? sort : undefined,
    order: order === "asc" || order === "desc" ? order : undefined,
    limit: url.searchParams.get("limit")
      ? Number(url.searchParams.get("limit"))
      : undefined,
    offset: url.searchParams.get("offset")
      ? Number(url.searchParams.get("offset"))
      : undefined,
  });
  return jsonResponse(result);
}

export async function PATCH({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const guard = await requireSuperadmin(db, session.user.id);
  if (guard instanceof Response) return guard;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  const inferenceId =
    typeof body.inferenceId === "string" ? body.inferenceId.trim() : "";
  if (!inferenceId) {
    return jsonResponse(
      { error: "inferenceId is required", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (typeof body.manualBoost !== "number") {
    return jsonResponse(
      { error: "manualBoost must be a number", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ModelScoringService(db);
    const model = await service.setManualBoost(inferenceId, body.manualBoost, {
      userId: new ObjectId(session.user.id),
      headers: request.headers,
    });
    return jsonResponse({ model });
  } catch (err) {
    if (err instanceof ScoringProfileValidationError) {
      const notFound = err.message.includes("not found");
      return jsonResponse(
        { error: err.message, code: notFound ? "NOT_FOUND" : "VALIDATION_ERROR" },
        notFound ? 404 : 400,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
