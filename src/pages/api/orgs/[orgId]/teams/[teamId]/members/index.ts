import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  requireAnyPermission,
  resolveTenantContext,
} from "../../../../../../../lib/middleware";
import { MembershipService } from "../../../../../../../lib/modules/membership/membership.service";
import {
  DuplicateMembershipError,
  InvalidRoleScopeError,
  SeatLimitError,
  UserNotFoundError,
  RoleNotFoundError,
} from "../../../../../../../lib/modules/membership/membership.schema";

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

  try {
    const service = new MembershipService(db, orgId);
    const members = await service.listTeamMembers(teamOid);
    return jsonResponse({ members });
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
    "member.invite",
  );
  if (permCheck instanceof Response) return permCheck;

  const teamOid = validateTeamId(params.teamId);
  if (teamOid instanceof Response) return teamOid;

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
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
