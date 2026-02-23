import { type Db, ObjectId } from "mongodb";
import type { PermissionKey } from "../modules/rbac/rbac.schema";
import { parseUserId } from "./ids";

export interface MembershipDoc {
  _id: ObjectId;
  userId: ObjectId;
  organizationId: ObjectId | null;
  teamId: ObjectId | null;
  roleId: ObjectId;
  createdAt: Date;
}

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

/**
 * Require the user to have the given permission in the org.
 * Superadmin has ALL permissions (cascading) and bypasses the permission check.
 */
export async function requirePermission(
  db: Db,
  userId: string | ObjectId,
  orgId: string | ObjectId,
  permission: PermissionKey,
): Promise<MembershipDoc | Response> {
  const userOidResult = parseUserId(userId);
  if (userOidResult instanceof Response) return userOidResult;
  const userOid = userOidResult;

  const orgOid = typeof orgId === "string" ? new ObjectId(orgId) : orgId;

  const superadminRole = await db
    .collection("roles")
    .findOne({ name: "superadmin" });

  if (superadminRole) {
    const superadminMembership = await db
      .collection<MembershipDoc>("memberships")
      .findOne({ userId: userOid, roleId: superadminRole._id });

    if (superadminMembership) {
      return superadminMembership;
    }
  }

  const memberships = await db
    .collection<MembershipDoc>("memberships")
    .find({ userId: userOid, organizationId: orgOid })
    .toArray();

  if (memberships.length === 0) {
    return errorResponse("Forbidden", "NO_MEMBERSHIP", 403);
  }

  const roleIds = [
    ...new Set(memberships.map((m) => m.roleId.toString())),
  ].map((id) => new ObjectId(id));

  const rolePerms = await db
    .collection("rolePermissions")
    .find({ roleId: { $in: roleIds } })
    .toArray();

  const permissionIds = rolePerms.map((rp) => rp.permissionId as ObjectId);

  const permissions = await db
    .collection("permissions")
    .find({ _id: { $in: permissionIds } })
    .toArray();

  const permissionKeys = new Set(permissions.map((p) => p.key as string));

  if (!permissionKeys.has(permission)) {
    return errorResponse("Forbidden", "INSUFFICIENT_PERMISSION", 403);
  }

  return memberships[0];
}

export async function requireSuperadmin(
  db: Db,
  userId: string | ObjectId,
): Promise<MembershipDoc | Response> {
  const userOidResult = parseUserId(userId);
  if (userOidResult instanceof Response) return userOidResult;
  const userOid = userOidResult;

  const superadminRole = await db
    .collection("roles")
    .findOne({ name: "superadmin" });

  if (!superadminRole) {
    return errorResponse("Forbidden", "SUPERADMIN_REQUIRED", 403);
  }

  const membership = await db
    .collection<MembershipDoc>("memberships")
    .findOne({ userId: userOid, roleId: superadminRole._id });

  if (!membership) {
    return errorResponse("Forbidden", "SUPERADMIN_REQUIRED", 403);
  }

  return membership;
}

/**
 * Returns user IDs that have the superadmin role. Used to hide presets (and
 * other resources) created by superadmins from non-superadmin users.
 */
export async function getSuperadminUserIds(db: Db): Promise<ObjectId[]> {
  const superadminRole = await db
    .collection("roles")
    .findOne({ name: "superadmin" });

  if (!superadminRole) return [];

  const memberships = await db
    .collection<MembershipDoc>("memberships")
    .find({ roleId: superadminRole._id })
    .toArray();

  return memberships.map((m) =>
    m.userId instanceof ObjectId ? m.userId : new ObjectId(m.userId),
  );
}
