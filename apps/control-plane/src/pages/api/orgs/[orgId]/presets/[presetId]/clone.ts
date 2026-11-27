import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../../lib/middleware";
import { PresetService } from "../../../../../../lib/modules/presets/preset.service";
import {
  PresetNameConflictError,
  PresetNotFoundError,
  WorkspaceLimitError,
} from "../../../../../../lib/modules/presets/preset.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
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
    "preset.create",
  );
  if (permCheck instanceof Response) return permCheck;

  const { presetId } = params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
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

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new PresetService(db, orgId);
    const presetOid = new ObjectId(presetId);
    const preset = await service.getPreset(presetOid);
    if (!preset) {
      return jsonResponse(
        { error: "Preset not found", code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    const superadminUserIds = await getSuperadminUserIds(db);
    const currentUserOid = new ObjectId(session.user.id);
    const isSuperadmin = superadminUserIds.some((id) =>
      id.equals(currentUserOid),
    );
    const createdBySuperadmin = superadminUserIds.some((id) =>
      id.equals(preset.createdBy),
    );
    if (!isSuperadmin && createdBySuperadmin) {
      return jsonResponse(
        { error: "Preset not found", code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    const isCreator = preset.createdBy.equals(currentUserOid);
    if (!isCreator && preset.visibility === "private") {
      return jsonResponse(
        { error: "Preset not found", code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    const cloned = await service.clonePreset(
      presetOid,
      (body.name as string).trim(),
      {
        headers: request.headers,
        actorId: currentUserOid,
      },
    );

    return jsonResponse(cloned, 201);
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof PresetNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof WorkspaceLimitError) {
      return jsonResponse(
        { error: err.message, code: "WORKSPACE_LIMIT_REACHED" },
        403,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
