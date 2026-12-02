import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
  resolveTeamIdForRequest,
  getSuperadminUserIds,
} from "../../../../../lib/middleware";
import { PresetService } from "../../../../../lib/modules/presets/preset.service";
import {
  PresetNameConflictError,
  WorkspaceLimitError,
} from "../../../../../lib/modules/presets/preset.schema";
import { BenchmarkScenarioNotFoundError } from "../../../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function GET({ params, request, url }: APIContext): Promise<Response> {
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

  const teamIdResult = await resolveTeamIdForRequest(
    db,
    request,
    orgId,
    session.user.id,
    url.searchParams.get("teamId"),
  );
  if (teamIdResult instanceof Response) return teamIdResult;
  const teamId = teamIdResult;

  const superadminUserIds = await getSuperadminUserIds(db);
  const currentUserOid = new ObjectId(session.user.id);
  const isSuperadmin = superadminUserIds.some((id) => id.equals(currentUserOid));

  try {
    const service = new PresetService(db, orgId);
    const presets = await service.listPresets(teamId, {
      excludeCreatedByUserIds: isSuperadmin ? undefined : superadminUserIds,
      userId: currentUserOid,
    });
    return jsonResponse({ presets });
  } catch {
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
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

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  // Validate required fields
  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (body.teamId !== undefined && body.teamId !== null) {
    if (typeof body.teamId !== "string") {
      return jsonResponse(
        { error: "teamId must be a string when provided", code: "VALIDATION_ERROR" },
        400,
      );
    }
    if (body.teamId.trim() !== "" && !ObjectId.isValid(body.teamId)) {
      return jsonResponse(
        { error: "teamId must be a valid ObjectId when provided", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  if (
    body.projectId !== undefined &&
    body.projectId !== null &&
    (typeof body.projectId !== "string" || !ObjectId.isValid(body.projectId))
  ) {
    return jsonResponse(
      { error: "projectId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  const presetKind =
    body.presetKind === "workspace" || body.presetKind === "requirements_profile"
      ? body.presetKind
      : undefined;

  const requirements = body.requirements as Record<string, unknown> | undefined;
  const isWorkspaceCreate = presetKind === "workspace";

  if (!isWorkspaceCreate) {
    if (!requirements || typeof requirements !== "object") {
      return jsonResponse(
        { error: "requirements must be an object", code: "VALIDATION_ERROR" },
        400,
      );
    }

    if (
      typeof requirements.taskType !== "string" ||
      requirements.taskType.trim().length === 0
    ) {
      return jsonResponse(
        { error: "requirements.taskType must be a non-empty string", code: "VALIDATION_ERROR" },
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

  try {
    const service = new PresetService(db, orgId);
    const explicitTeamId =
      typeof body.teamId === "string" && body.teamId.trim() !== "" ? body.teamId : null;

    const teamIdResult = await resolveTeamIdForRequest(
      db,
      request,
      orgId,
      session.user.id,
      explicitTeamId,
    );
    if (teamIdResult instanceof Response) return teamIdResult;

    const defaultVisibility = isWorkspaceCreate ? "team" : "org";

    const preset = await service.createPreset(
      {
        presetKind: presetKind ?? (isWorkspaceCreate ? "workspace" : undefined),
        teamId: teamIdResult.toString(),
        projectId: body.projectId as string | undefined,
        name: (body.name as string).trim(),
        description:
          body.description && typeof body.description === "string"
            ? body.description.trim()
            : undefined,
        requirements: isWorkspaceCreate
          ? undefined
          : (body.requirements as CreatePresetInput["requirements"]),
        visibility:
          (body.visibility as "private" | "team" | "org" | undefined) ?? defaultVisibility,
        scenarioId:
          isWorkspaceCreate && typeof body.scenarioId === "string" && body.scenarioId.trim()
            ? body.scenarioId.trim()
            : undefined,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(preset, 201);
  } catch (err) {
    if (err instanceof PresetNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "PRESET_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof BenchmarkScenarioNotFoundError) {
      return jsonResponse({ error: err.message, code: "SCENARIO_NOT_FOUND" }, 400);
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

type CreatePresetInput = import("../../../../../lib/modules/presets/preset.schema").CreatePresetInput;
