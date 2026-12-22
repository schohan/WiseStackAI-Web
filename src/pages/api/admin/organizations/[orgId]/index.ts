import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import { getOrganizationDetail } from "../../../../../lib/modules/admin/admin.service";
import {
  OrganizationService,
  OrgNotFoundError,
} from "../../../../../lib/modules/organization/organization.service";
import type { UpdateOrganizationInput } from "../../../../../lib/modules/organization/organization.schema";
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

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { orgId } = params;

  if (!orgId || !ObjectId.isValid(orgId)) {
    return jsonResponse({ error: "Invalid organization ID", code: "INVALID_ORG_ID" }, 400);
  }

  try {
    const detail = await getOrganizationDetail(db, orgId);

    if (!detail) {
      return jsonResponse({ error: "Organization not found", code: "ORG_NOT_FOUND" }, 404);
    }

    return jsonResponse(detail);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const superadminCheck = await requireSuperadmin(db, session.user.id);
  if (superadminCheck instanceof Response) return superadminCheck;

  const { orgId } = params;

  if (!orgId || !ObjectId.isValid(orgId)) {
    return jsonResponse({ error: "Invalid organization ID", code: "INVALID_ORG_ID" }, 400);
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }

  const input: UpdateOrganizationInput = {};
  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return jsonResponse({ error: "name must be a non-empty string", code: "VALIDATION_ERROR" }, 400);
    }
    input.name = body.name.trim();
  }
  if (body.settings !== undefined) {
    if (typeof body.settings !== "object" || body.settings === null) {
      return jsonResponse({ error: "settings must be an object", code: "VALIDATION_ERROR" }, 400);
    }
    input.settings = body.settings as UpdateOrganizationInput["settings"];
  }
  if (body.featureFlags !== undefined) {
    if (typeof body.featureFlags !== "object" || body.featureFlags === null) {
      return jsonResponse({ error: "featureFlags must be an object", code: "VALIDATION_ERROR" }, 400);
    }
    input.featureFlags = body.featureFlags as Record<string, boolean>;
  }

  if (Object.keys(input).length === 0) {
    return jsonResponse({ error: "No updatable fields provided", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new OrganizationService(db);
    const updated = await service.updateOrganization(new ObjectId(orgId), input, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return jsonResponse(updated);
  } catch (err) {
    if (err instanceof OrgNotFoundError) {
      return jsonResponse({ error: err.message, code: "ORG_NOT_FOUND" }, 404);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
