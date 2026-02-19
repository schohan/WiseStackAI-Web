import { type Db, ObjectId } from "mongodb";
import type { PermissionKey } from "../modules/rbac/rbac.schema";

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

export async function requirePermission(
  db: Db,
  userId: string | ObjectId,
  orgId: string | ObjectId,
  permission: PermissionKey,
): Promise<MembershipDoc | Response> {
  const userOid = typeof userId === "string" ? new ObjectId(userId) : userId;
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
  const userOid = typeof userId === "string" ? new ObjectId(userId) : userId;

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
