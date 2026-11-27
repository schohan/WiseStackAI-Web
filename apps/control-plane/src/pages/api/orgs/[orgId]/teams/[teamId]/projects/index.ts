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
  ProjectLimitError,
} from "../../../../../../../lib/modules/project/project.schema";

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
    "project.read",
  );
  if (permCheck instanceof Response) return permCheck;

  const { teamId } = params;
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
      400,
    );
  }

  const teamOid = new ObjectId(teamId);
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
    const projects = await service.listProjects(teamOid);
    return jsonResponse({ projects });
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
    "project.create",
  );
  if (permCheck instanceof Response) return permCheck;

  const { teamId } = params;
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
      400,
    );
  }

  const teamOid = new ObjectId(teamId);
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

  if (typeof body.name !== "string" || body.name.trim().length === 0) {
    return jsonResponse(
      { error: "name must be a non-empty string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (
    body.description !== undefined &&
    body.description !== null &&
    typeof body.description !== "string"
  ) {
    return jsonResponse(
      { error: "description must be a string", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new ProjectService(db, orgId);
    const project = await service.createProject(
      teamOid,
      {
        name: body.name.trim(),
        description: body.description
          ? (body.description as string).trim()
          : undefined,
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
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
