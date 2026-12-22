import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../lib/middleware";
import { SystemConfigService } from "../../../../lib/modules/system-config/system-config.service";
import {
  type ConfigScope,
  type ConfigValueType,
  ConfigValidationError,
} from "../../../../lib/modules/system-config/system-config.schema";
import { logger } from "../../../../lib/shared/logger";

export const prerender = false;

const VALID_SCOPES: ConfigScope[] = ["global", "tier", "org"];
const VALID_VALUE_TYPES: ConfigValueType[] = ["string", "number", "boolean", "json"];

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

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const key = params.key;
  if (!key) {
    return jsonResponse(
      { error: "key parameter is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const url = new URL(request.url);
  const scope = url.searchParams.get("scope") as ConfigScope | null;
  const scopeId = url.searchParams.get("scopeId") ?? undefined;

  if (scope && !VALID_SCOPES.includes(scope)) {
    return jsonResponse(
      { error: `scope must be one of: ${VALID_SCOPES.join(", ")}`, code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new SystemConfigService(db);
    const entry = await service.getByKey(key, scope ?? undefined, scopeId);

    if (!entry) {
      return jsonResponse(
        { error: `Config key "${key}" not found`, code: "NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(entry);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const key = params.key;
  if (!key) {
    return jsonResponse(
      { error: "key parameter is required", code: "VALIDATION_ERROR" },
      400,
    );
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

  const { value, valueType, scope, scopeId, description } = body;

  if (value === undefined) {
    return jsonResponse(
      { error: "value is required", code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (!valueType || !VALID_VALUE_TYPES.includes(valueType as ConfigValueType)) {
    return jsonResponse(
      { error: `valueType must be one of: ${VALID_VALUE_TYPES.join(", ")}`, code: "VALIDATION_ERROR" },
      400,
    );
  }
  if (!scope || !VALID_SCOPES.includes(scope as ConfigScope)) {
    return jsonResponse(
      { error: `scope must be one of: ${VALID_SCOPES.join(", ")}`, code: "VALIDATION_ERROR" },
      400,
    );
  }
  if ((scope === "tier" || scope === "org") && (!scopeId || typeof scopeId !== "string")) {
    return jsonResponse(
      { error: "scopeId is required for tier and org scopes", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new SystemConfigService(db);
    const entry = await service.setConfig(
      {
        key,
        value,
        valueType: valueType as ConfigValueType,
        scope: scope as ConfigScope,
        scopeId: scopeId as string | undefined,
        description: typeof description === "string" ? description.trim() : undefined,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(entry);
  } catch (err) {
    if (err instanceof ConfigValidationError) {
      return jsonResponse(
        { error: err.message, code: "VALIDATION_ERROR" },
        400,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function DELETE({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const key = params.key;
  if (!key) {
    return jsonResponse(
      { error: "key parameter is required", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const url = new URL(request.url);
  const scope = url.searchParams.get("scope") as ConfigScope | null;
  const scopeId = url.searchParams.get("scopeId") ?? undefined;

  if (!scope || !VALID_SCOPES.includes(scope)) {
    return jsonResponse(
      { error: `scope is required and must be one of: ${VALID_SCOPES.join(", ")}`, code: "VALIDATION_ERROR" },
      400,
    );
  }
  if ((scope === "tier" || scope === "org") && (!scopeId || typeof scopeId !== "string")) {
    return jsonResponse(
      { error: "scopeId is required for tier and org scopes", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new SystemConfigService(db);
    const deleted = await service.deleteConfig(
      key,
      scope,
      scope === "global" ? undefined : scopeId,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    if (!deleted) {
      return jsonResponse(
        { error: `Config key "${key}" not found for the given scope`, code: "NOT_FOUND" },
        404,
      );
    }

    return jsonResponse({ deleted: true, entry: deleted });
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
