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
import { PresetNotFoundError } from "../../../../../../lib/modules/presets/preset.schema";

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

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "preset.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const { presetId } = params;
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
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
    const createdByOid =
      preset.createdBy instanceof ObjectId
        ? preset.createdBy
        : new ObjectId(String(preset.createdBy));
    const isCreator = createdByOid.equals(currentUserOid);
    if (!isCreator && preset.visibility === "private") {
      return jsonResponse(
        { error: "Preset not found", code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    const matches = await service.matchPresetToModels(presetOid);
    return jsonResponse({ matches });
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    console.error("[presets/match]", err);
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
