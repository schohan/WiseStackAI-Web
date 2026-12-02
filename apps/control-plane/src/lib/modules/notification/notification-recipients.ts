import type { Db, ObjectId } from "mongodb";
import { MEMBERSHIPS_COLLECTION, MEMBERSHIP_STATUS, type MembershipDocument } from "../membership/membership.schema";
import { PRESETS_COLLECTION, type PresetDocument } from "../presets/preset.schema";
import { workspaceOwnerId } from "../presets/workspace-owner";

/**
 * Who receives an in-app notification. Each event names its audience instead of the whole org:
 * approvers for a proposal, the owner and watchers for drift, the person who started a run.
 */

const ACTIVE = { $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }] };

/**
 * Active members who can approve decisions for a workspace: an org-level membership, or one in
 * the workspace's team, whose role grants `benchmark.approve`. `anyTeam` counts every team.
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

/** The workspace's owner (its creator for workspaces made before owners existed). */
export async function workspaceOwnerFor(db: Db, orgId: ObjectId, workspaceId: ObjectId | null | undefined): Promise<ObjectId[]> {
  if (!workspaceId) return [];
  const workspace = await db
    .collection<PresetDocument>(PRESETS_COLLECTION)
    .findOne({ _id: workspaceId, organizationId: orgId }, { projection: { ownerId: 1, createdBy: 1 } });
  return workspace ? [workspaceOwnerId(workspace)] : [];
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
