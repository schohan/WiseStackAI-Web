import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import { requireAuth, requirePermission, resolveTenantContext } from "../../../../../../lib/middleware";
import {
  transferWorkspaceOwner,
  WorkspaceOwnerError,
  workspaceOwnership,
} from "../../../../../../lib/modules/presets/workspace-owner";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json" } });
}

/** The current owner and the members who could take the workspace over. */
export async function GET({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "preset.read");
  if (permCheck instanceof Response) return permCheck;
  if (!params.presetId || !ObjectId.isValid(params.presetId)) {
    return jsonResponse({ error: "Invalid workspace ID", code: "VALIDATION_ERROR" }, 400);
  }
  try {
    return jsonResponse(await workspaceOwnership(db, orgId, new ObjectId(params.presetId)));
  } catch (err) {
    if (err instanceof WorkspaceOwnerError) return jsonResponse({ error: err.message, code: err.code }, 404);
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}

/** Transfers a workspace: `{ ownerId }`. The owner or an org/team admin may do it. */
export async function PUT({ params, request }: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;
  const db = getMongoDb();
  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;
  const permCheck = await requirePermission(db, session.user.id, orgId, "preset.update");
  if (permCheck instanceof Response) return permCheck;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse({ error: "Invalid JSON body", code: "INVALID_BODY" }, 400);
  }
  if (!params.presetId || !ObjectId.isValid(params.presetId) || typeof body.ownerId !== "string" || !ObjectId.isValid(body.ownerId)) {
    return jsonResponse({ error: "A workspace and a new owner are required", code: "VALIDATION_ERROR" }, 400);
  }

  try {
    const ownerId = await transferWorkspaceOwner(db, orgId, new ObjectId(params.presetId), new ObjectId(body.ownerId), {
      actorId: new ObjectId(session.user.id),
      headers: request.headers,
    });
    return jsonResponse({ ownerId: ownerId.toString() });
  } catch (err) {
    if (err instanceof WorkspaceOwnerError) {
      const status = err.code === "NOT_FOUND" ? 404 : err.code === "FORBIDDEN" ? 403 : 400;
      return jsonResponse({ error: err.message, code: err.code }, status);
    }
    return jsonResponse({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
}
