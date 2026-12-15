import { type Db, ObjectId } from "mongodb";
import type { PermissionKey } from "../modules/rbac/rbac.schema";
import { PERMISSION_KEYS } from "../modules/rbac/rbac.schema";
import { MEMBERSHIP_STATUS } from "../modules/membership/membership.schema";
import { parseUserId } from "./ids";
import type { ApiKeyAuthSession } from "./auth";
import { getBoundApiKeySession } from "../request-context";
import {
  assertApiKeyGrant,
  auditMachineCall,
} from "./api-key-access";

export interface MembershipDoc {
  _id: ObjectId;
  userId: ObjectId;
  organizationId: ObjectId | null;
  teamId: ObjectId | null;
  roleId: ObjectId;
  status?: string;
  createdAt: Date;
}

/** Only active memberships grant access. Missing status is treated as active. */
const ACTIVE_MEMBERSHIP_FILTER = {
  $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
};

function errorResponse(error: string, code: string, status: number): Response {
  return new Response(JSON.stringify({ error, code }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

async function roleHasPermission(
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
    .find({ userId: userOid, organizationId: orgOid, ...ACTIVE_MEMBERSHIP_FILTER })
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

/**
 * Permission keys the user holds in the org. Superadmin holds every key.
 * An empty set means the user has no active membership.
 */
export async function permissionKeysForUser(
  db: Db,
  userId: string | ObjectId,
  orgId: string | ObjectId,
): Promise<Set<string>> {
  const userOidResult = parseUserId(userId);
  if (userOidResult instanceof Response) return new Set();

  const superadminRole = await db.collection("roles").findOne({ name: "superadmin" });
  if (superadminRole) {
    const superadminMembership = await db.collection<MembershipDoc>("memberships").findOne({
      userId: userOidResult,
      roleId: superadminRole._id,
    });
    if (superadminMembership) return new Set(PERMISSION_KEYS);
  }

  const orgOid = typeof orgId === "string" ? new ObjectId(orgId) : orgId;
  const memberships = await db
    .collection<MembershipDoc>("memberships")
    .find({ userId: userOidResult, organizationId: orgOid, ...ACTIVE_MEMBERSHIP_FILTER })
    .toArray();
  if (memberships.length === 0) return new Set();

  const roleIds = [...new Set(memberships.map((m) => m.roleId.toString()))].map(
    (id) => new ObjectId(id),
  );
  const rolePerms = await db
    .collection("rolePermissions")
    .find({ roleId: { $in: roleIds } })
    .toArray();
  const permissionIds = rolePerms.map((rp) => rp.permissionId as ObjectId);
  const permissions = await db
    .collection("permissions")
    .find({ _id: { $in: permissionIds } })
    .toArray();
  return new Set(permissions.map((p) => p.key as string));
}

/**
 * Require the user to have the given permission in the org.
 * Superadmin has ALL permissions (cascading) and bypasses the permission check.
 * Cookie sessions are unchanged. A bound API-key session must also carry the permission.
 */
export async function requirePermission(
  db: Db,
  userId: string | ObjectId,
  orgId: string | ObjectId,
  permission: PermissionKey,
): Promise<MembershipDoc | Response> {
  const apiKeySession = getBoundApiKeySession();
  if (apiKeySession) {
    const denied = await assertApiKeyGrant(db, apiKeySession, orgId, permission);
    if (denied) return denied;
  }

  const membership = await roleHasPermission(db, userId, orgId, permission);
  if (membership instanceof Response) return membership;

  if (apiKeySession) {
    await auditMachineCall(db, apiKeySession, orgId, permission);
  }
  return membership;
}

/**
 * Full machine-client check: key grant plus the creator's current role.
 * Returns null when the call is allowed.
 */
export async function requireMachineAccess(
  db: Db,
  session: ApiKeyAuthSession,
  orgId: string | ObjectId,
  permission: PermissionKey,
  headers?: Headers,
): Promise<Response | null> {
  const denied = await assertApiKeyGrant(db, session, orgId, permission);
  if (denied) return denied;

  const membership = await roleHasPermission(db, session.user.id, orgId, permission);
  if (membership instanceof Response) return membership;

  await auditMachineCall(db, session, orgId, permission, headers);
  return null;
}

/**
 * Require the user to have at least one of the given permissions in the org.
 * Superadmin bypasses. Use when multiple permissions grant the same access (e.g. team.view or team.manage).
 */
export async function requireAnyPermission(
  db: Db,
  userId: string | ObjectId,
  orgId: string | ObjectId,
  permissions: PermissionKey[],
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
    .find({ userId: userOid, organizationId: orgOid, ...ACTIVE_MEMBERSHIP_FILTER })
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

  const perms = await db
    .collection("permissions")
    .find({ _id: { $in: permissionIds } })
    .toArray();

  const keys = new Set(perms.map((p) => p.key as string));
  const hasAny = permissions.some((p) => keys.has(p));

  if (!hasAny) {
    return errorResponse("Forbidden", "INSUFFICIENT_PERMISSION", 403);
  }

  return memberships[0];
}

/**
 * Like requireSuperadmin, but returns 404 for non-superadmin callers
 * so admin-only surfaces do not leak their existence.
 */
export async function requireSuperadminOrNotFound(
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
    return errorResponse("Not found", "NOT_FOUND", 404);
  }

  const membership = await db
    .collection<MembershipDoc>("memberships")
    .findOne({ userId: userOid, roleId: superadminRole._id });

  if (!membership) {
    return errorResponse("Not found", "NOT_FOUND", 404);
  }

  return membership;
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
 * Require organization admin (org_admin role in the org) or platform superadmin.
 * Use for actions reserved to org admins (e.g. mock credit purchase).
 */
export async function requireOrgAdmin(
  db: Db,
  userId: string | ObjectId,
  orgId: string | ObjectId,
): Promise<MembershipDoc | Response> {
  const userOidResult = parseUserId(userId);
  if (userOidResult instanceof Response) return userOidResult;
  const userOid = userOidResult;

  const orgOid = typeof orgId === "string" ? new ObjectId(orgId) : orgId;

  const superadminRole = await db.collection("roles").findOne({ name: "superadmin" });
  if (superadminRole) {
    const superadminMembership = await db
      .collection<MembershipDoc>("memberships")
      .findOne({ userId: userOid, roleId: superadminRole._id });
    if (superadminMembership) return superadminMembership;
  }

  const orgAdminRole = await db.collection("roles").findOne({ name: "org_admin" });
  if (!orgAdminRole) {
    return errorResponse("Forbidden", "ORG_ADMIN_ROLE_MISSING", 403);
  }

  const membership = await db.collection<MembershipDoc>("memberships").findOne({
    userId: userOid,
    organizationId: orgOid,
    roleId: orgAdminRole._id,
    ...ACTIVE_MEMBERSHIP_FILTER,
  });

  if (!membership) {
    return errorResponse(
      "Only organization admins can perform this action",
      "ORG_ADMIN_REQUIRED",
      403,
    );
  }

  return membership;
}

/**
 * Returns permission keys for the user in the given org (all roles combined).
 * Used for UI visibility (e.g. sidebar, settings tabs). Superadmin is not
 * given all keys here; callers should treat superadmin as "show all" when needed.
 */
export async function getPermissionsForUserInOrg(
	db: Db,
	userId: string | ObjectId,
	orgId: string | ObjectId,
): Promise<string[]> {
	const userOidResult = parseUserId(userId);
	if (userOidResult instanceof Response) return [];
	const userOid = userOidResult;
	const orgOid = typeof orgId === "string" ? new ObjectId(orgId) : orgId;

	const memberships = await db
		.collection<MembershipDoc>("memberships")
		.find({ userId: userOid, organizationId: orgOid, ...ACTIVE_MEMBERSHIP_FILTER })
		.toArray();
	if (memberships.length === 0) return [];

	const roleIds = [...new Set(memberships.map((m) => m.roleId.toString()))].map(
		(id) => new ObjectId(id),
	);
	const rolePerms = await db
		.collection("rolePermissions")
		.find({ roleId: { $in: roleIds } })
		.toArray();
	const permissionIds = rolePerms.map((rp) => rp.permissionId as ObjectId);
	const permissions = await db
		.collection("permissions")
		.find({ _id: { $in: permissionIds } })
		.toArray();
	return [...new Set(permissions.map((p) => p.key as string))];
}

/**
 * Returns user IDs that have the superadmin role. Used to hide projects (and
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
