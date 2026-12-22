import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import {
  transferProjectOwner,
  ProjectOwnerError,
  projectOwnership,
} from "../../../../../../lib/modules/projects/project-owner";
import { logger } from "../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** The current owner and the members who could take the project over. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "project.read");
  if (permCheck instanceof Response) return permCheck;
  if (!params.projectId || !ObjectId.isValid(params.projectId)) {
    return jsonResponse({ error: "Invalid project ID", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    return jsonResponse(
      await projectOwnership(db, orgId, new ObjectId(params.projectId), new ObjectId(session.user.id)),
    );
  } catch (err) {
    if (err instanceof ProjectOwnerError) return jsonResponse({ error: err.message, code: err.code }, 404);
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

/** Transfers a project: `{ ownerId }`. The owner or an org/team admin may do it. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "project.update");
  if (permCheck instanceof Response) return permCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  if (!params.projectId || !ObjectId.isValid(params.projectId) || typeof body.ownerId !== "string" || !ObjectId.isValid(body.ownerId)) {
    return jsonResponse({ error: "A project and a new owner are required", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const ownerId = await transferProjectOwner(db, orgId, new ObjectId(params.projectId), new ObjectId(body.ownerId), {
      actorId: new ObjectId(session.user.id),
      headers: request.headers,
    });
    return jsonResponse({ ownerId: ownerId.toString() });
  } catch (err) {
    if (err instanceof ProjectOwnerError) {
      const status = err.code === "NOT_FOUND" ? 404 : err.code === "FORBIDDEN" ? 403 : 400;
      return jsonResponse({ error: err.message, code: err.code }, status);
    }
    logger.error({ err }, "request failed");
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
