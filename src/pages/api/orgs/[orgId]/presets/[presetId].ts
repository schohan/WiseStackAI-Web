import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import { PresetService } from "../../../../../lib/modules/presets/preset.service";
import {
  PresetNameConflictError,
  PresetNotFoundError,
} from "../../../../../lib/modules/presets/preset.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validatePresetId(
  presetId: string | undefined,
): Response | ObjectId {
  if (!presetId || !ObjectId.isValid(presetId)) {
    return jsonResponse(
      { error: "Invalid preset ID", code: "INVALID_PRESET_ID" },
      400,
    );
  }
  return new ObjectId(presetId);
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

  const presetOid = validatePresetId(params.presetId);
  if (presetOid instanceof Response) return presetOid;

  try {
    const service = new PresetService(db, orgId);
    const preset = await service.getPreset(presetOid);

    if (!preset) {
      return jsonResponse(
        { error: "Preset not found", code: "PRESET_NOT_FOUND" },
        404,
      );
    }

    const superadminUserIds = await getSuperadminUserIds(db);
    const currentUserOid = new ObjectId(session.user.id);
    const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));
    const createdBySuperadmin = superadminUserIds.some((id) =>
      id.equals(preset.createdBy),
    );
    if (!isSuperadmin && createdBySuperadmin) {
      return jsonResponse(
        { error: "Preset not found", code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    // Creator always has access; private presets are only visible to the creator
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

    return jsonResponse({ preset, matches });
  } catch (err) {
    console.error("[presets/get]", err);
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

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "preset.update",
  );
  if (permCheck instanceof Response) return permCheck;

  const presetOid = validatePresetId(params.presetId);
  if (presetOid instanceof Response) return presetOid;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return jsonResponse(
        { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  if (
    body.visibility !== undefined &&
    body.visibility !== "private" &&
    body.visibility !== "team" &&
    body.visibility !== "org"
  ) {
    return jsonResponse(
      {
        error: "visibility must be 'private', 'team', or 'org'",
        code: "VALIDATION_ERROR",
      },
      400,
    );
  }

  const input: Record<string, unknown> = {};
  if (body.name !== undefined) input.name = (body.name as string).trim();
  if (body.description !== undefined) input.description = body.description;
  if (body.requirements !== undefined) input.requirements = body.requirements;
  if (body.visibility !== undefined) input.visibility = body.visibility;
  if (body.teamId !== undefined) {
    input.teamId =
      body.teamId === null || body.teamId === ""
        ? null
        : (body.teamId as string);
  }
  if (body.scenarioId !== undefined) {
    if (typeof body.scenarioId !== "string" || body.scenarioId.trim().length === 0) {
      return jsonResponse(
        { error: "scenarioId must be a non-empty string", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.scenarioId = (body.scenarioId as string).trim();
  }
  if (body.shortlistedModelIds !== undefined) {
    if (!Array.isArray(body.shortlistedModelIds)) {
      return jsonResponse(
        { error: "shortlistedModelIds must be an array", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.shortlistedModelIds = body.shortlistedModelIds.map(String);
  }

  if (Object.keys(input).length === 0) {
    return jsonResponse(
      { error: "No updatable fields provided", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new PresetService(db, orgId);
    const existing = await service.getPreset(presetOid);
    if (existing) {
      const superadminUserIds = await getSuperadminUserIds(db);
      const currentUserOid = new ObjectId(session.user.id);
      const isSuperadmin = superadminUserIds.some((id) =>
        id.equals(currentUserOid),
      );
      const createdBySuperadmin = superadminUserIds.some((id) =>
        id.equals(existing.createdBy),
      );
      if (!isSuperadmin && createdBySuperadmin) {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
      const isCreator = existing.createdBy.equals(currentUserOid);
      if (!isCreator && existing.visibility === "private") {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
    }

    const updated = await service.updatePreset(
      presetOid,
      input as {
        name?: string;
        description?: string;
        scenarioId?: string;
        requirements?: Record<string, unknown>;
        visibility?: "private" | "team" | "org";
        teamId?: string | null;
        shortlistedModelIds?: string[];
        lastEvaluationId?: string;
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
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
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

export async function DELETE({
  params,
  request,
}: APIContext): Promise<Response> {
  const session = await requireAuth(request);
  if (session instanceof Response) return session;

  const db = getMongoDb();

  const orgId = await resolveTenantContext(db, params, session);
  if (orgId instanceof Response) return orgId;

  const permCheck = await requirePermission(
    db,
    session.user.id,
    orgId,
    "preset.delete",
  );
  if (permCheck instanceof Response) return permCheck;

  const presetOid = validatePresetId(params.presetId);
  if (presetOid instanceof Response) return presetOid;

  try {
    const service = new PresetService(db, orgId);
    const existing = await service.getPreset(presetOid);
    if (existing) {
      const superadminUserIds = await getSuperadminUserIds(db);
      const currentUserOid = new ObjectId(session.user.id);
      const isSuperadmin = superadminUserIds.some((id) =>
        id.equals(currentUserOid),
      );
      const createdBySuperadmin = superadminUserIds.some((id) =>
        id.equals(existing.createdBy),
      );
      if (!isSuperadmin && createdBySuperadmin) {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
      const isCreator = existing.createdBy.equals(currentUserOid);
      if (!isCreator && existing.visibility === "private") {
        return jsonResponse(
          { error: "Preset not found", code: "PRESET_NOT_FOUND" },
          404,
        );
      }
    }

    await service.deletePreset(presetOid, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof PresetNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
