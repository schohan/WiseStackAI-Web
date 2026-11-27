import { type Db, ObjectId } from "mongodb";
import type { AuthSession } from "./auth";
import { parseUserId } from "./ids";

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

export async function resolveTenantContext(
  db: Db,
  params: Record<string, string | undefined>,
  session: AuthSession,
): Promise<ObjectId | Response> {
  const rawOrgId = params.orgId;

  if (!rawOrgId) {
    return errorResponse(
      "Missing organization ID",
      "MISSING_ORG_ID",
      400,
    );
  }

  if (!ObjectId.isValid(rawOrgId)) {
    return errorResponse(
      "Invalid organization ID",
      "INVALID_ORG_ID",
      400,
    );
  }

  const userOidResult = parseUserId(session.user.id);
  if (userOidResult instanceof Response) return userOidResult;
  const userOid = userOidResult;

  const orgId = new ObjectId(rawOrgId);

  const org = await db.collection("organizations").findOne({ _id: orgId });
  if (!org) {
    return errorResponse("Organization not found", "ORG_NOT_FOUND", 404);
  }

  const membership = await db.collection("memberships").findOne({
    userId: userOid,
    organizationId: orgId,
  });

  if (membership) {
    return orgId;
  }

  const superadminRole = await db
    .collection("roles")
    .findOne({ name: "superadmin" });

  if (superadminRole) {
    const superadminMembership = await db
      .collection("memberships")
      .findOne({ userId: userOid, roleId: superadminRole._id });

    if (superadminMembership) {
      return orgId;
    }
  }

  return errorResponse("Forbidden", "NO_ORG_MEMBERSHIP", 403);
}
