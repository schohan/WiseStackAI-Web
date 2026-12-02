import type { APIContext } from "astro";
import { workspaceOwnerId } from "../../../../../lib/modules/presets/workspace-owner";
import { ObjectId, type Db } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { AUTH_COLLECTIONS } from "../../../../../lib/modules/auth/auth.schema";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import { userIsOrgAdmin } from "../../../../../lib/team-context";
import { PresetService } from "../../../../../lib/modules/presets/preset.service";
import {
  PresetNameConflictError,
  PresetNotFoundError,
  WorkspaceDeleteBlockedError,
} from "../../../../../lib/modules/presets/preset.schema";
import { BenchmarkScenarioNotFoundError } from "../../../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema";

export const prerender = false;

async function loadCreator(
  db: Db,
  userId: ObjectId,
): Promise<{ name: string | null; email: string | null } | undefined> {
  const user = await db.collection(AUTH_COLLECTIONS.users).findOne(
    { _id: userId },
    { projection: { name: 1, email: 1 } },
  );
  if (!user) return undefined;
  const name = typeof user.name === "string" ? user.name.trim() : "";
  const email = typeof user.email === "string" ? user.email.trim() : "";
  if (!name && !email) return undefined;
  return { name: name || null, email: email || null };
}

/** Owner, organization admin, or superadmin may rename, archive, or delete a workspace. */
async function canGovernWorkspace(
  db: Db,
  orgId: ObjectId,
  userId: ObjectId,
  createdBy: ObjectId,
): Promise<boolean> {
  if (createdBy.equals(userId)) return true;
  if (await userIsOrgAdmin(db, userId, orgId)) return true;
  const superadminIds = await getSuperadminUserIds(db);
  return superadminIds.some((id) => id.equals(userId));
}

function governanceDenied(): Response {
  return jsonResponse(
    {
      error: "Only the workspace owner or an organization admin can change this workspace.",
      code: "FORBIDDEN",
    },
    403,
  );
}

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
    const creator = await loadCreator(db, createdByOid);
    const ownerId = workspaceOwnerId(preset as { ownerId?: ObjectId; createdBy: ObjectId });
    const owner = ownerId.equals(createdByOid) ? creator : await loadCreator(db, ownerId);

    return jsonResponse({
      preset: {
        ...preset,
        ...(creator ? { creator } : {}),
        ownerId: ownerId.toString(),
        ...(owner ? { owner } : {}),
      },
      matches,
    });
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

  if (
    body.status !== undefined &&
    body.status !== "active" &&
    body.status !== "archived"
  ) {
    return jsonResponse(
      {
        error: "status must be 'active' or 'archived'",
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
  if (body.status !== undefined) {
    input.status = body.status;
  }
  if (body.scenarioId !== undefined) {
    if (body.scenarioId !== null && typeof body.scenarioId !== "string") {
      return jsonResponse(
        { error: "scenarioId must be a string or null", code: "VALIDATION_ERROR" },
        400,
      );
    }
    input.scenarioId = typeof body.scenarioId === "string" && body.scenarioId.trim()
      ? body.scenarioId.trim()
      : null;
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
      const changesLifecycle =
        body.name !== undefined ||
        body.description !== undefined ||
        body.scenarioId !== undefined ||
        body.status !== undefined;
      if (
        existing.presetKind === "workspace" &&
        changesLifecycle &&
        !(await canGovernWorkspace(db, orgId, currentUserOid, existing.createdBy))
      ) {
        return governanceDenied();
      }
    }

    const updated = await service.updatePreset(
      presetOid,
      input as {
        name?: string;
        description?: string;
        requirements?: Record<string, unknown>;
        visibility?: "private" | "team" | "org";
        teamId?: string | null;
        status?: "active" | "archived";
        scenarioId?: string | null;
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
    if (err instanceof BenchmarkScenarioNotFoundError) {
      return jsonResponse({ error: err.message, code: "SCENARIO_NOT_FOUND" }, 400);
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
      if (existing.presetKind === "workspace") {
        const allowed = await canGovernWorkspace(
          db,
          orgId,
          currentUserOid,
          existing.createdBy,
        );
        if (!allowed) return governanceDenied();
      } else {
        const permCheck = await requirePermission(
          db,
          session.user.id,
          orgId,
          "preset.delete",
        );
        if (permCheck instanceof Response) return permCheck;
      }
    } else {
      const permCheck = await requirePermission(
        db,
        session.user.id,
        orgId,
        "preset.delete",
      );
      if (permCheck instanceof Response) return permCheck;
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
    if (err instanceof WorkspaceDeleteBlockedError) {
      return jsonResponse(
        {
          error: err.message,
          code:
            err.reason === "active_benchmarks"
              ? "WORKSPACE_HAS_ACTIVE_BENCHMARKS"
              : "WORKSPACE_HAS_MONITORING",
        },
        409,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
