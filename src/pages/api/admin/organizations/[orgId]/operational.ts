import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import {
  OrgOperationalNotFoundError,
  updateOrganizationOperational,
  type UpdateOrganizationOperationalInput,
} from "../../../../../lib/modules/admin/admin-operational.service";
import {
  FEATURE_FLAG_KEYS,
  type FeatureFlagKey,
  ConfigValidationError,
} from "../../../../../lib/modules/system-config/system-config.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { orgId } = params;
  if (!orgId || !ObjectId.isValid(orgId)) {
    return jsonResponse(
      { error: "Invalid organization ID", code: "INVALID_ORG_ID" },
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

  const input: UpdateOrganizationOperationalInput = {};

  if ("auditLogRetentionWeeks" in body) {
    const v = body.auditLogRetentionWeeks;
    if (v !== null && typeof v !== "number") {
      return jsonResponse(
        {
          error: "auditLogRetentionWeeks must be a number or null",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
    input.auditLogRetentionWeeks = v as number | null;
  }

  if ("fileRetentionDays" in body) {
    const v = body.fileRetentionDays;
    if (v !== null && typeof v !== "number") {
      return jsonResponse(
        { error: "fileRetentionDays must be a number or null", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.fileRetentionDays = v as number | null;
  }

  if ("auditLegalHold" in body) {
    const v = body.auditLegalHold as { reason?: unknown } | null;
    if (v !== null && (typeof v !== "object" || typeof v.reason !== "string")) {
      return jsonResponse({ error: "auditLegalHold must be { reason } or null", code: "VALIDATION_ERROR" }, 400);
    }
    input.auditLegalHold = v === null ? null : { reason: v.reason as string };
  }

  if ("featureFlags" in body) {
    if (
      typeof body.featureFlags !== "object" ||
      body.featureFlags === null ||
      Array.isArray(body.featureFlags)
    ) {
      return jsonResponse(
        { error: "featureFlags must be an object", code: "VALIDATION_ERROR" },
        400,
      );
    }
    const flags: Partial<Record<FeatureFlagKey, boolean | null>> = {};
    for (const [key, value] of Object.entries(
      body.featureFlags as Record<string, unknown>,
    )) {
      if (!FEATURE_FLAG_KEYS.includes(key as FeatureFlagKey)) {
        return jsonResponse(
          { error: `Unknown feature flag: ${key}`, code: "VALIDATION_ERROR" },
          400,
        );
      }
      if (value !== null && typeof value !== "boolean") {
        return jsonResponse(
          {
            error: `featureFlags.${key} must be a boolean or null`,
            code: "VALIDATION_ERROR",
          },
          400,
        );
      }
      flags[key as FeatureFlagKey] = value as boolean | null;
    }
    input.featureFlags = flags;
  }

  if ("apiRateLimitPerMinute" in body) {
    const v = body.apiRateLimitPerMinute;
    if (v !== null && typeof v !== "number") {
      return jsonResponse(
        {
          error: "apiRateLimitPerMinute must be a number or null",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
    input.apiRateLimitPerMinute = v as number | null;
  }

  if ("maintenanceWindowCron" in body) {
    const v = body.maintenanceWindowCron;
    if (v !== null && typeof v !== "string") {
      return jsonResponse(
        {
          error: "maintenanceWindowCron must be a string or null",
          code: "VALIDATION_ERROR",
        },
        400,
      );
    }
    input.maintenanceWindowCron = v as string | null;
  }

  try {
    const operational = await updateOrganizationOperational(
      db,
      new ObjectId(orgId),
      input,
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );
    return jsonResponse({ operational });
  } catch (err) {
    if (err instanceof OrgOperationalNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "ORG_NOT_FOUND" },
        404,
      );
    }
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
