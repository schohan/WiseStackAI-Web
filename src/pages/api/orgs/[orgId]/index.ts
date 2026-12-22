import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../lib/middleware";
import {
  OrganizationService,
  OrgNotFoundError,
} from "../../../../lib/modules/organization/organization.service";
import type { UpdateOrganizationInput } from "../../../../lib/modules/organization/organization.schema";
import { logger } from "../../../../lib/shared/logger";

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

  try {
    const service = new OrganizationService(db);
    const org = await service.getOrganization(orgId);

    if (!org) {
      return jsonResponse({ error: "Organization not found", code: "ORG_NOT_FOUND" }, 404);
    }

    return jsonResponse(org);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(db, session.user.id, orgId, "org.manage");
  if (permCheck instanceof Response) return permCheck;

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
    // These have their own validated, audited routes (operational is superadmin only).
    const owned = ["modelAccess", "governance", "operational"].filter((key) => key in (body.settings as object));
    if (owned.length > 0) {
      return jsonResponse(
        { error: `settings.${owned[0]} can't be changed here`, code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.settings = body.settings as UpdateOrganizationInput["settings"];
  }
  if (body.featureFlags !== undefined) {
    // Feature flags are platform settings: superadmins change them in Admin → Tenants.
    return jsonResponse(
      { error: "featureFlags can't be changed here", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (Object.keys(input).length === 0) {
    return jsonResponse({ error: "No updatable fields provided", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const service = new OrganizationService(db);
    const updated = await service.updateOrganization(orgId, input, {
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
