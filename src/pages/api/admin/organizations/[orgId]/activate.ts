import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { requireAuth, requireSuperadmin } from "../../../../../lib/middleware";
import {
  OrganizationService,
  OrgNotFoundError,
} from "../../../../../lib/modules/organization/organization.service";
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
    return jsonResponse({ error: "Invalid organization ID", code: "INVALID_ORG_ID" }, 400);
  }

  try {
    const service = new OrganizationService(db);
    const updated = await service.activateOrganization(new ObjectId(orgId), {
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
