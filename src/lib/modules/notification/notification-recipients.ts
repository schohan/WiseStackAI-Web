import type { Db, ObjectId } from "mongodb";
import { MEMBERSHIPS_COLLECTION, MEMBERSHIP_STATUS, type MembershipDocument } from "../membership/membership.schema";
import { PROJECTS_COLLECTION, type ProjectDocument } from "../projects/project.schema";
import { projectOwnerId } from "../projects/project-owner";

/**
 * Who receives an in-app notification. Each event names its audience instead of the whole org:
 * approvers for a proposal, the owner and watchers for drift, the person who started a run.
 */

const ACTIVE = { $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }] };

/**
 * Active members who can approve decisions for a project: an org-level membership, or one in
 * the project's team, whose role grants `benchmark.approve`. `anyTeam` counts every team.
 */
export async function approversFor(
  db: Db,
  orgId: ObjectId,
  teamId: ObjectId | null | undefined,
  options: { anyTeam?: boolean } = {},
): Promise<ObjectId[]> {
  const permission = await db.collection<{ _id: ObjectId; key: string }>("permissions").findOne({ key: "benchmark.approve" });
  if (!permission) return [];
  const grants = await db
    .collection<{ roleId: ObjectId; permissionId: ObjectId }>("rolePermissions")
    .find({ permissionId: permission._id })
    .toArray();
  if (grants.length === 0) return [];
  const orgLevel = [{ teamId: null }, { teamId: { $exists: false } }];
  const scope = teamId ? [...orgLevel, { teamId }] : orgLevel;
  const memberships = await db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({
      organizationId: orgId,
      roleId: { $in: grants.map((grant) => grant.roleId) },
      $and: options.anyTeam ? [ACTIVE] : [ACTIVE, { $or: scope }],
    })
    .toArray();
  return uniqueIds(memberships.map((m) => m.userId));
}

/** Active org-level members whose role grants `permissionKey`, e.g. org admins for `org.manage`. */
export async function orgMembersWithPermission(db: Db, orgId: ObjectId, permissionKey: string): Promise<ObjectId[]> {
  const permission = await db.collection<{ _id: ObjectId; key: string }>("permissions").findOne({ key: permissionKey });
  if (!permission) return [];
  const grants = await db
    .collection<{ roleId: ObjectId; permissionId: ObjectId }>("rolePermissions")
    .find({ permissionId: permission._id })
    .toArray();
  if (grants.length === 0) return [];
  const memberships = await db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({
      organizationId: orgId,
      roleId: { $in: grants.map((grant) => grant.roleId) },
      $and: [ACTIVE, { $or: [{ teamId: null }, { teamId: { $exists: false } }] }],
    })
    .toArray();
  return uniqueIds(memberships.map((m) => m.userId));
}

/** Everyone who runs the platform. */
export async function superadminIds(db: Db): Promise<ObjectId[]> {
  const role = await db.collection<{ _id: ObjectId; name: string }>("roles").findOne({ name: "superadmin" });
  if (!role) return [];
  const memberships = await db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({ roleId: role._id, ...ACTIVE })
    .toArray();
  return uniqueIds(memberships.map((m) => m.userId));
}

/** The project's owner (its creator for projects made before owners existed). */
export async function projectOwnerFor(db: Db, orgId: ObjectId, projectId: ObjectId | null | undefined): Promise<ObjectId[]> {
  if (!projectId) return [];
  const project = await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .findOne({ _id: projectId, organizationId: orgId }, { projection: { ownerId: 1, createdBy: 1 } });
  return project ? [projectOwnerId(project)] : [];
}

/** Ids in order, once each, leaving out `exclude` (e.g. the person who acted). */
export function uniqueIds(ids: Array<ObjectId | null | undefined>, exclude: Array<ObjectId | null | undefined> = []): ObjectId[] {
  const skip = new Set(exclude.filter(Boolean).map((id) => id!.toString()));
  const seen = new Set<string>();
  const out: ObjectId[] = [];
  for (const id of ids) {
    if (!id) continue;
    const key = id.toString();
    if (skip.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(id);
  }
  return out;
}
