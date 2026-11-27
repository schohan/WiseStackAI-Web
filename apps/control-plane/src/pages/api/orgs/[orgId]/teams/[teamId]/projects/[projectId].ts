import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import { TEAMS_COLLECTION } from "../../../../../../../lib/modules/teams/team.schema";
import { ProjectService } from "../../../../../../../lib/modules/project/project.service";
import {
  ProjectNameConflictError,
  ProjectNotFoundError,
} from "../../../../../../../lib/modules/project/project.schema";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateTeamId(teamId: string | undefined): Response | ObjectId {
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
      400,
    );
  }
  return new ObjectId(teamId);
}

function validateProjectId(
  projectId: string | undefined,
): Response | ObjectId {
  if (!projectId || !ObjectId.isValid(projectId)) {
    return jsonResponse(
      { error: "Invalid project ID", code: "INVALID_PROJECT_ID" },
      400,
    );
  }
  return new ObjectId(projectId);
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
    "project.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const teamOid = validateTeamId(params.teamId);
  if (teamOid instanceof Response) return teamOid;

  const projectOid = validateProjectId(params.projectId);
  if (projectOid instanceof Response) return projectOid;

  const team = await db
    .collection(TEAMS_COLLECTION)
    .findOne({ _id: teamOid, organizationId: orgId });
  if (!team) {
    return jsonResponse(
      { error: "Team not found", code: "TEAM_NOT_FOUND" },
      404,
    );
  }

  try {
    const service = new ProjectService(db, orgId);
    const project = await service.getProject(projectOid);

    if (!project) {
      return jsonResponse(
        { error: "Project not found", code: "PROJECT_NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(project);
  } catch {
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
    "project.update",
  );
  if (permCheck instanceof Response) return permCheck;

  const teamOid = validateTeamId(params.teamId);
  if (teamOid instanceof Response) return teamOid;

  const projectOid = validateProjectId(params.projectId);
  if (projectOid instanceof Response) return projectOid;

  const team = await db
    .collection(TEAMS_COLLECTION)
    .findOne({ _id: teamOid, organizationId: orgId });
  if (!team) {
    return jsonResponse(
      { error: "Team not found", code: "TEAM_NOT_FOUND" },
      404,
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

  if (body.name !== undefined) {
    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return jsonResponse(
        { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== "string") {
      return jsonResponse(
        { error: "description must be a string", code: "VALIDATION_ERROR" },
        400,
      );
    }
  }

  const input: Record<string, unknown> = {};
  if (body.name !== undefined) input.name = (body.name as string).trim();
  if (body.description !== undefined) {
    input.description = body.description
      ? (body.description as string).trim()
      : body.description;
  }

  if (Object.keys(input).length === 0) {
    return jsonResponse(
      { error: "No updatable fields provided", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ProjectService(db, orgId);
    const updated = await service.updateProject(
      projectOid,
      input as { name?: string; description?: string },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof ProjectNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NAME_CONFLICT" },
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
    "project.delete",
  );
  if (permCheck instanceof Response) return permCheck;

  const teamOid = validateTeamId(params.teamId);
  if (teamOid instanceof Response) return teamOid;

  const projectOid = validateProjectId(params.projectId);
  if (projectOid instanceof Response) return projectOid;

  const team = await db
    .collection(TEAMS_COLLECTION)
    .findOne({ _id: teamOid, organizationId: orgId });
  if (!team) {
    return jsonResponse(
      { error: "Team not found", code: "TEAM_NOT_FOUND" },
      404,
    );
  }

  try {
    const service = new ProjectService(db, orgId);
    await service.archiveProject(projectOid, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof ProjectNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "PROJECT_NOT_FOUND" },
        404,
      );
    }
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
