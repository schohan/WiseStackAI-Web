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
import { ProjectService } from "../../../../../lib/modules/projects/project.service";
import { projectOwnerId } from "../../../../../lib/modules/projects/project-owner";
import { loadCreatorProfiles } from "../../../../../lib/modules/auth/creator-profiles";
import {
  ProjectNameConflictError,
  ProjectLimitError,
} from "../../../../../lib/modules/projects/project.schema";
import { logger } from "../../../../../lib/shared/logger";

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
    "project.read",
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
    const service = new ProjectService(db, orgId);
    const projects = await service.listProjects(teamId, {
      excludeCreatedByUserIds: isSuperadmin ? undefined : superadminUserIds,
      userId: currentUserOid,
    });
    // Owner names for the Projects page cards, in one lookup.
    const ownerIds = projects.map((project) => projectOwnerId(project));
    const profiles = await loadCreatorProfiles(db, ownerIds);
    return jsonResponse({
      projects: projects.map((project, index) => {
        const owner = profiles.get(ownerIds[index]!.toString());
        return { ...project, ownerId: ownerIds[index]!.toString(), ...(owner ? { owner } : {}) };
      }),
    });
  } catch (err) {
    logger.error({ err }, "request failed");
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
    "project.create",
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
    const service = new ProjectService(db, orgId);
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

    const project = await service.createProject(
      {
        teamId: teamIdResult.toString(),
        name: (body.name as string).trim(),
        description:
          body.description && typeof body.description === "string"
            ? body.description.trim()
            : undefined,
        visibility: (body.visibility as "private" | "team" | "org" | undefined) ?? "team",
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(project, 201);
  } catch (err) {
    if (err instanceof ProjectNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof ProjectLimitError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_LIMIT_REACHED" },
        403,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}

type CreateProjectInput = import("../../../../../lib/modules/projects/project.schema").CreateProjectInput;
