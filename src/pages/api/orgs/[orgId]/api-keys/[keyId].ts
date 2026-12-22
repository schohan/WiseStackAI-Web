import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  requireAnyPermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { ApiKeyService } from "../../../../../lib/modules/api-key/api-key.service";
import {
  ApiKeyNotFoundError,
  ApiKeyAlreadyRevokedError,
} from "../../../../../lib/modules/api-key/api-key.schema";
import { SystemConfigService } from "../../../../../lib/modules/system-config/system-config.service";
import { logger } from "../../../../../lib/shared/logger";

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

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    ["apikey.create", "apikey.revoke"],
  );
  if (permCheck instanceof Response) return permCheck;
  if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableApiAccess"))) {
    return jsonResponse({ error: "API access is not enabled", code: "FEATURE_DISABLED" }, 403);
  }

  const { keyId } = params;
  if (!keyId || !ObjectId.isValid(keyId)) {
    return jsonResponse(
      { error: "Invalid API key ID", code: "INVALID_KEY_ID" },
      400,
    );
  }

  try {
    const service = new ApiKeyService(db, orgId);
    const key = await service.getApiKey(new ObjectId(keyId));

    if (!key) {
      return jsonResponse(
        { error: "API key not found", code: "APIKEY_NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(key);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function DELETE({
  params,
  request,
}: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "apikey.revoke",
  );
  if (permCheck instanceof Response) return permCheck;
  if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableApiAccess"))) {
    return jsonResponse({ error: "API access is not enabled", code: "FEATURE_DISABLED" }, 403);
  }

  const { keyId } = params;
  if (!keyId || !ObjectId.isValid(keyId)) {
    return jsonResponse(
      { error: "Invalid API key ID", code: "INVALID_KEY_ID" },
      400,
    );
  }

  try {
    const service = new ApiKeyService(db, orgId);
    await service.revokeApiKey(new ObjectId(keyId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof ApiKeyNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "APIKEY_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof ApiKeyAlreadyRevokedError) {
      return jsonResponse(
        { error: err.message, code: "APIKEY_ALREADY_REVOKED" },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
