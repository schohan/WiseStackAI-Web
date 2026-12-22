import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { ModelScoringService } from "../../../../lib/features/model-scoring/workflows/scoring/model-scoring.service";
import {
  SCORING_CATEGORIES,
  ScoringProfileValidationError,
} from "../../../../lib/features/model-scoring/workflows/scoring/model-scoring.schema";
import { logger } from "../../../../lib/shared/logger";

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

  const service = new ModelScoringService(db);
  const profile = await service.getProfile();
  return jsonResponse({
    profile,
    categories: SCORING_CATEGORIES.map((c) => ({ id: c.id, label: c.label })),
  });
}

export async function PUT({ request }: APIContext): Promise<Response> {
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

  try {
    const service = new ModelScoringService(db);
    const profile = await service.saveProfile(body, {
      userId: new ObjectId(session.user.id),
      headers: request.headers,
    });
    return jsonResponse({ profile });
  } catch (err) {
    if (err instanceof ScoringProfileValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
