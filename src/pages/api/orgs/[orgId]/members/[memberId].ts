import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../lib/db-config";
import { AUTH_COLLECTIONS } from "../../../../../lib/modules/auth/auth.schema";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../lib/middleware";
import { MembershipService } from "../../../../../lib/modules/membership/membership.service";
import {
  MembershipNotFoundError,
  LastOrgAdminError,
  InvalidRoleScopeError,
  RoleNotFoundError,
} from "../../../../../lib/modules/membership/membership.schema";
import { logger } from "../../../../../lib/shared/logger";

export const prerender = false;

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function validateMemberId(memberId: string | undefined): ObjectId | Response {
  if (!memberId || !ObjectId.isValid(memberId)) {
    return jsonResponse(
      { error: "Invalid member ID", code: "INVALID_MEMBER_ID" },
      400,
    );
  }
  return new ObjectId(memberId);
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
    "member.manage",
  );
  if (permCheck instanceof Response) return permCheck;

  const memberOid = validateMemberId(params.memberId);
  if (memberOid instanceof Response) return memberOid;

  try {
    const service = new MembershipService(db, orgId);
    const member = await service.getMember(memberOid);

    if (!member) {
      return jsonResponse(
        { error: "Membership not found", code: "MEMBERSHIP_NOT_FOUND" },
        404,
      );
    }

    return jsonResponse(member);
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
    "member.manage",
  );
  if (permCheck instanceof Response) return permCheck;

  const memberOid = validateMemberId(params.memberId);
  if (memberOid instanceof Response) return memberOid;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return jsonResponse(
      { error: "Invalid JSON body", code: "INVALID_BODY" },
      400,
    );
  }

  if (
    typeof body.roleId !== "string" ||
    !ObjectId.isValid(body.roleId)
  ) {
    return jsonResponse(
      { error: "roleId must be a valid ObjectId", code: "VALIDATION_ERROR" },
      400,
    );
  }

  try {
    const service = new MembershipService(db, orgId);
    const updated = await service.changeRole(
      memberOid,
      new ObjectId(body.roleId),
      {
        headers: request.headers,
        actorId: new ObjectId(session.user.id),
      },
    );

    return jsonResponse(updated);
  } catch (err) {
    if (err instanceof MembershipNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "MEMBERSHIP_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof LastOrgAdminError) {
      return jsonResponse(
        { error: err.message, code: "LAST_ORG_ADMIN" },
        403,
      );
    }
    if (err instanceof InvalidRoleScopeError) {
      return jsonResponse(
        { error: err.message, code: "INVALID_ROLE_SCOPE" },
        400,
      );
    }
    if (err instanceof RoleNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "ROLE_NOT_FOUND" },
        404,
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
    "member.remove",
  );
  if (permCheck instanceof Response) return permCheck;

  const memberOid = validateMemberId(params.memberId);
  if (memberOid instanceof Response) return memberOid;

  try {
    const service = new MembershipService(db, orgId);
    const member = await service.getMember(memberOid);
    if (!member) {
      return jsonResponse(
        { error: "Membership not found", code: "MEMBERSHIP_NOT_FOUND" },
        404,
      );
    }

    const userId = new ObjectId(member.user.id);
    await service.removeUserFromOrg(userId, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });

    await db
      .collection(AUTH_COLLECTIONS.sessions)
      .deleteMany({ userId });

    return new Response(null, { status: 204 });
  } catch (err) {
    if (err instanceof MembershipNotFoundError) {
      return jsonResponse(
        { error: err.message, code: "MEMBERSHIP_NOT_FOUND" },
        404,
      );
    }
    if (err instanceof LastOrgAdminError) {
      return jsonResponse(
        { error: err.message, code: "LAST_ORG_ADMIN" },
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
