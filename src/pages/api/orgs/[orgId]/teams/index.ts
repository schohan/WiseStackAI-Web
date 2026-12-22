import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  requireAnyPermission,
  resolveTenantContext,
  parseUserId,
} from "../../../../../lib/middleware";
import {
  TeamService,
} from "../../../../../lib/modules/teams/team.service";
import { teamsUserCanAddMembers } from "../../../../../lib/modules/teams/team-member-access";
import {
  TeamNameConflictError,
  TeamLimitError,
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

  try {
    const service = new TeamService(db, orgId);
    const teams = await service.listTeams();
    const userOid = parseUserId(session.user.id);
    const access =
      userOid instanceof Response
        ? new Map<string, boolean>()
        : await teamsUserCanAddMembers(db, userOid, orgId, teams);
    return jsonResponse({
      teams: teams.map((team) => ({
        ...team,
        canAddMembers: access.get(team._id.toString()) ?? false,
      })),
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
    "team.create",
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
    const service = new TeamService(db, orgId);
    const team = await service.createTeam(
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

    return jsonResponse(team, 201);
  } catch (err) {
    if (err instanceof TeamNameConflictError) {
      return jsonResponse(
        { error: err.message, code: "TEAM_NAME_CONFLICT" },
        409,
      );
    }
    if (err instanceof TeamLimitError) {
      return jsonResponse(
        { error: err.message, code: "TEAM_LIMIT_REACHED" },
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
