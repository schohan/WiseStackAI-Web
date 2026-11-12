import { type Db, ObjectId } from "mongodb";
import { MEMBERSHIP_STATUS } from "../membership/membership.schema";

const ACTIVE_MEMBERSHIP = {
  $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }],
};

export interface TeamAddTarget {
  _id: ObjectId;
  createdBy?: ObjectId | string | null;
}

function sameUser(value: unknown, userId: ObjectId): boolean {
  if (value instanceof ObjectId) return value.equals(userId);
  if (typeof value === "string" && ObjectId.isValid(value)) {
    return new ObjectId(value).equals(userId);
  }
  return false;
}

/**
 * Who may add existing org members to a team:
 * platform superadmins, org roles that can invite members, the team admin
 * of that team, and the person who created the team.
 */
export async function teamsUserCanAddMembers(
  db: Db,
  userId: ObjectId,
  orgId: ObjectId,
  teams: TeamAddTarget[],
): Promise<Map<string, boolean>> {
  const access = new Map<string, boolean>();
  if (teams.length === 0) return access;

  const superadminRole = await db.collection("roles").findOne({ name: "superadmin" });
  if (superadminRole) {
    const superadmin = await db.collection("memberships").findOne({
      userId,
      roleId: superadminRole._id,
    });
    if (superadmin) {
      for (const team of teams) access.set(team._id.toString(), true);
      return access;
    }
  }

  const memberships = await db
    .collection("memberships")
    .find({ userId, organizationId: orgId, ...ACTIVE_MEMBERSHIP })
    .toArray();

  const roleIds = [...new Set(memberships.map((membership) => String(membership.roleId)))].map(
    (id) => new ObjectId(id),
  );

  const invitePermission = await db.collection("permissions").findOne({ key: "member.invite" });
  const inviteRoleIds = new Set<string>();
  if (invitePermission && roleIds.length > 0) {
    const grants = await db
      .collection("rolePermissions")
      .find({ roleId: { $in: roleIds }, permissionId: invitePermission._id })
      .toArray();
    for (const grant of grants) inviteRoleIds.add(String(grant.roleId));
  }

  const orgWideInvite = memberships.some(
    (membership) => !membership.teamId && inviteRoleIds.has(String(membership.roleId)),
  );
  const teamAdminIds = new Set(
    memberships
      .filter(
        (membership) =>
          membership.teamId && inviteRoleIds.has(String(membership.roleId)),
      )
      .map((membership) => String(membership.teamId)),
  );

  for (const team of teams) {
    const teamId = team._id.toString();
    access.set(
      teamId,
      orgWideInvite || teamAdminIds.has(teamId) || sameUser(team.createdBy, userId),
    );
  }

  return access;
}

export async function userCanAddMembersToTeam(
  db: Db,
  userId: ObjectId,
  orgId: ObjectId,
  team: TeamAddTarget,
): Promise<boolean> {
  const access = await teamsUserCanAddMembers(db, userId, orgId, [team]);
  return access.get(team._id.toString()) ?? false;
}
