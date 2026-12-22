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
  ApiKeyPermissionEscalationError,
  ApiKeySystemScopeError,
  type ApiKeyScope,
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

const VALID_SCOPES: ApiKeyScope[] = ["system", "organization"];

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

  try {
    const service = new ApiKeyService(db, orgId);
    const keys = await service.listApiKeys();
    return jsonResponse({ keys });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function POST({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "apikey.create",
  );
  if (permCheck instanceof Response) return permCheck;
  if (!(await new SystemConfigService(db).isFeatureEnabled(orgId, "enableApiAccess"))) {
    return jsonResponse({ error: "API access is not enabled", code: "FEATURE_DISABLED" }, 403);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (typeof body.label !== "string" || body.label.trim().length === 0) {
    return jsonResponse(
      { error: "label must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (
    typeof body.scope !== "string" ||
    !VALID_SCOPES.includes(body.scope as ApiKeyScope)
  ) {
    return jsonResponse(
      {
        error: `scope must be one of: ${VALID_SCOPES.join(", ")}`,
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  if (!Array.isArray(body.permissions)) {
    return jsonResponse(
      { error: "permissions must be an array of strings", code: "VALIDATION_ERROR" },
      400,
    );
  }

  for (const perm of body.permissions) {
    if (typeof perm !== "string") {
      return jsonResponse(
        { error: "Each permission must be a string", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  if (
    body.expiresAt !== undefined &&
    body.expiresAt !== null &&
    (typeof body.expiresAt !== "string" || isNaN(Date.parse(body.expiresAt as string)))
  ) {
    return jsonResponse(
      { error: "expiresAt must be a valid ISO date string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ApiKeyService(db, orgId);
    const result = await service.createApiKey(
      {
        label: body.label.trim(),
        scope: body.scope as ApiKeyScope,
        permissions: body.permissions as string[],
        expiresAt: body.expiresAt
          ? new Date(body.expiresAt as string)
          : undefined,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(result, 201);
  } catch (err) {
    if (err instanceof ApiKeySystemScopeError) {
      return jsonResponse({ error: err.message, code: "SYSTEM_SCOPE_FORBIDDEN" }, 403);
    }
    if (err instanceof ApiKeyPermissionEscalationError) {
      return jsonResponse({ error: err.message, code: "PERMISSION_ESCALATION" }, 403);
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
