import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  requireAnyPermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { TeamService } from "../../../../../lib/modules/teams/team.service";
import {
  TeamNameConflictError,
  TeamNotFoundError,
  TeamHasActiveProjectsError,
  DefaultTeamDeleteError,
} from "../../../../../lib/modules/teams/team.schema";
import { logger } from "../../../../../lib/shared/logger";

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

  const permCheck = await requireAnyPermission(
    db,
    session.user.id,
    orgId,
    ["team.view", "team.manage"],
  );
  if (permCheck instanceof Response) return permCheck;

  const { teamId } = params;
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
      400,
    );
  }

  try {
    const service = new TeamService(db, orgId);
    const team = await service.getTeam(new ObjectId(teamId));

    if (!team) {
      return jsonResponse(
        { error: "Team not found", code: "TEAM_NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(team);
  } catch (err) {
    logger.error({ err }, "request failed");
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
    "team.manage",
  );
  if (permCheck instanceof Response) return permCheck;

  const { teamId } = params;
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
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
    const service = new TeamService(db, orgId);
    const updated = await service.updateTeam(
      new ObjectId(teamId),
      input as { name?: string; description?: string },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
  } catch (err) {
    if (err instanceof TeamNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "TEAM_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof TeamNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "TEAM_NAME_CONFLICT" },
        409,
      );
    }
    logger.error({ err }, "request failed");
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
    "team.delete",
  );
  if (permCheck instanceof Response) return permCheck;

  const { teamId } = params;
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
      400,
    );
  }

  try {
    const service = new TeamService(db, orgId);
    await service.deleteTeam(new ObjectId(teamId), {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof TeamNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "TEAM_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof DefaultTeamDeleteError) {
      return jsonResponse(
        { error: err.message, code: "DEFAULT_TEAM_DELETE" },
        403,
      );
    }
    if (err instanceof TeamHasActiveProjectsError) {
      return jsonResponse(
        { error: err.message, code: "TEAM_HAS_PROJECTS" },
        409,
      );
    }
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
