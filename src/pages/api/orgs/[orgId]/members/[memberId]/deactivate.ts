import type { APIContext } from "astro";
import { ObjectId } from "mongodb";
import { getMongoDb } from "../../../../../../lib/db-config";
import {
  requireAuth,
  requirePermission,
  resolveTenantContext,
} from "../../../../../../lib/middleware";
import { MembershipService } from "../../../../../../lib/modules/membership/membership.service";
import {
  MembershipNotFoundError,
  LastOrgAdminError,
} from "../../../../../../lib/modules/membership/membership.schema";
import { logger } from "../../../../../../lib/shared/logger";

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

/**
 * POST /api/orgs/[orgId]/members/[memberId]/deactivate
 * Deactivate a member (reversible via reactivate). UC-1.10.
 */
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
    "member.manage",
  );
  if (permCheck instanceof Response) return permCheck;

  const memberOid = validateMemberId(params.memberId);
  if (memberOid instanceof Response) return memberOid;

  try {
    const service = new MembershipService(db, orgId);
    const updated = await service.deactivateMember(memberOid, {
      headers: request.headers,
      actorId: new ObjectId(session.user.id),
    });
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
    logger.error({ err }, "request failed");
    return jsonResponse(
      { error: "Internal server error", code: "INTERNAL_ERROR" },
      500,
    );
  }
}
