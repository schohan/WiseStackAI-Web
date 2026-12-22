import type { APIContext } from "astro";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin, parseUserId } from "../../../../lib/middleware";
import {
  listFeatureReleases,
  updateFeatureRelease,
} from "../../../../lib/modules/admin/feature-release.service";
import { ConfigValidationError } from "../../../../lib/modules/system-config/system-config.schema";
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
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  try {
    const features = await listFeatureReleases(db);
    return jsonResponse({ features });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function PUT({ request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();
  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const actorId = parseUserId(session.user.id);
  if (actorId instanceof Response) return actorId;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  if (typeof body.key !== "string" || typeof body.mode !== "string") {
    return jsonResponse(
      { error: "key and mode are required", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (body.tenantIds !== undefined && !Array.isArray(body.tenantIds)) {
    return jsonResponse(
      { error: "tenantIds must be a list of organization ids", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const feature = await updateFeatureRelease(
      db,
      {
        key: body.key,
        mode: body.mode,
        tenantIds: body.tenantIds ?? [],
      },
      { headers: request.headers, actorId },
    );
    return jsonResponse({ feature });
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      return jsonResponse({ error: err.message, code: "VALIDATION_ERROR" }, 400);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
