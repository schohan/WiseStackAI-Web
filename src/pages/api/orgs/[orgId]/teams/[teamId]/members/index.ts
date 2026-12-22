import type { APIContext } from "astro";
import { type Db, ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requireAnyPermission,
  resolveTenantContext,
  parseUserId,
} from "../../../../../../../lib/middleware";
import { MembershipService } from "../../../../../../../lib/modules/membership/membership.service";
import { TeamService } from "../../../../../../../lib/modules/teams/team.service";
import { userCanAddMembersToTeam } from "../../../../../../../lib/modules/teams/team-member-access";
import {
  DuplicateMembershipError,
  InvalidRoleScopeError,
  SeatLimitError,
  UserNotFoundError,
  RoleNotFoundError,
  NotOrganizationMemberError,
} from "../../../../../../../lib/modules/membership/membership.schema";
import { logger } from "../../../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateTeamId(teamId: string | undefined): ObjectId | Response {
  if (!teamId || !ObjectId.isValid(teamId)) {
    return jsonResponse(
      { error: "Invalid team ID", code: "INVALID_TEAM_ID" },
      400,
    );
  }
  return new ObjectId(teamId);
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

  const teamOid = validateTeamId(params.teamId);
  if (teamOid instanceof Response) return teamOid;

  const available = new URL(request.url).searchParams.get("available");
  if (available === "1" || available === "true") {
    return listAddableMembers(db, orgId, teamOid, session.user.id);
  }

  try {
    const service = new MembershipService(db, orgId);
    const members = await service.listTeamMembers(teamOid);
    return jsonResponse({ members });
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

  const teamOid = validateTeamId(params.teamId);
  if (teamOid instanceof Response) return teamOid;

  const allowed = await assertCanAddMembers(db, orgId, teamOid, session.user.id);
  if (allowed instanceof Response) return allowed;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (typeof body.userId !== "string" || !ObjectId.isValid(body.userId)) {
    return jsonResponse(
      { error: "userId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  if (typeof body.roleId !== "string" || !ObjectId.isValid(body.roleId)) {
    return jsonResponse(
      { error: "roleId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new MembershipService(db, orgId);
    const membership = await service.addMember(
      {
        userId: new ObjectId(body.userId),
        roleId: new ObjectId(body.roleId),
        teamId: teamOid,
      },
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(membership, 201);
  } catch (err) {
    if (err instanceof NotOrganizationMemberError) {
      return jsonResponse(
        { error: err.message, code: "NOT_ORG_MEMBER" },
        400,
      );
    }
    if (err instanceof UserNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "USER_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof RoleNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "ROLE_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof InvalidRoleScopeError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_ROLE_SCOPE" },
        400,
      );
    }
    if (err instanceof DuplicateMembershipError) {
      return jsonResponse(
        { error: err.message, code: "DUPLICATE_MEMBERSHIP" },
        409,
      );
    }
    if (err instanceof SeatLimitError) {
      return jsonResponse(
        { error: err.message, code: "SEAT_LIMIT" },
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

async function assertCanAddMembers(
  db: Db,
  orgId: ObjectId,
  teamId: ObjectId,
  userId: string,
): Promise<true | Response> {
  const userOid = parseUserId(userId);
  if (userOid instanceof Response) return userOid;

  const team = await new TeamService(db, orgId).getTeam(teamId);
  if (!team) {
    return jsonResponse(
      { error: "Team not found", code: "TEAM_NOT_FOUND" },
      404,
    );
  }

  const allowed = await userCanAddMembersToTeam(db, userOid, orgId, team);
  if (!allowed) {
    return jsonResponse(
      {
        error: "You can add members to a team you created or administer",
        code: "INSUFFICIENT_PERMISSION",
      },
      403,
    );
  }

  return true;
}

async function listAddableMembers(
  db: Db,
  orgId: ObjectId,
  teamId: ObjectId,
  userId: string,
): Promise<Response> {
  const allowed = await assertCanAddMembers(db, orgId, teamId, userId);
  if (allowed instanceof Response) return allowed;

  try {
    const service = new MembershipService(db, orgId);
    const result = await service.listAddableOrgMembers(teamId);
    return jsonResponse(result);
  } catch (err) {
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
