import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { createAuditEntry } from "../audit/audit.helper";
import { AuditLogRepository } from "../audit/audit.repository";
import { MEMBERSHIPS_COLLECTION, MEMBERSHIP_STATUS, type MembershipDocument } from "../membership/membership.schema";
import { NotificationService } from "../notification/notification.service";
import { PRESETS_COLLECTION, type PresetDocument } from "./preset.schema";

/**
 * Workspace ownership. The owner answers for the workspace: decisions, drift alerts and
 * approvals route to them. Workspaces created before owners existed fall back to their creator.
 */

export class WorkspaceOwnerError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "FORBIDDEN" | "INVALID_OWNER",
  ) {
    super(message);
    this.name = "WorkspaceOwnerError";
  }
}

interface OwnerContext {
  actorId: ObjectId;
  headers: Headers;
}

export function workspaceOwnerId(workspace: Pick<PresetDocument, "ownerId" | "createdBy">): ObjectId {
  return workspace.ownerId ?? workspace.createdBy;
}

const ACTIVE = { $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }] };

async function activeMemberships(db: Db, orgId: ObjectId, userId: ObjectId): Promise<MembershipDocument[]> {
  return db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({ organizationId: orgId, userId, ...ACTIVE })
    .toArray();
}

/** Org-level members see every workspace; team members see their team's workspaces. */
function canSeeWorkspace(memberships: MembershipDocument[], workspace: Pick<PresetDocument, "teamId">): boolean {
  return memberships.some((m) => !m.teamId || (workspace.teamId !== null && m.teamId.equals(workspace.teamId)));
}

async function roleNames(db: Db, memberships: MembershipDocument[]): Promise<Map<string, string>> {
  const roles = await db
    .collection<{ _id: ObjectId; name: string }>("roles")
    .find({ _id: { $in: memberships.map((m) => m.roleId) } }, { projection: { name: 1 } })
    .toArray();
  return new Map(roles.map((role) => [role._id.toString(), role.name]));
}

/** Org admins, and team admins of the workspace's team, can move ownership; so can the owner. */
async function canTransfer(db: Db, orgId: ObjectId, workspace: PresetDocument, actorId: ObjectId): Promise<boolean> {
  if (workspaceOwnerId(workspace).equals(actorId)) return true;
  const memberships = await activeMemberships(db, orgId, actorId);
  const names = await roleNames(db, memberships);
  return memberships.some((m) => {
    const role = names.get(m.roleId.toString());
    if (role === "org_admin" || role === "superadmin") return true;
    return role === "team_admin" && workspace.teamId !== null && m.teamId?.equals(workspace.teamId) === true;
  });
}

async function findWorkspace(db: Db, orgId: ObjectId, workspaceId: ObjectId): Promise<PresetDocument> {
  const workspace = await db
    .collection<PresetDocument>(PRESETS_COLLECTION)
    .findOne({ _id: workspaceId, organizationId: orgId, presetKind: "workspace" });
  if (!workspace) throw new WorkspaceOwnerError("Workspace not found", "NOT_FOUND");
  return workspace;
}

async function setOwner(
  db: Db,
  orgId: ObjectId,
  workspace: PresetDocument,
  newOwnerId: ObjectId,
  ctx: OwnerContext,
  reason: "transfer" | "owner_left",
): Promise<void> {
  const previousOwnerId = workspaceOwnerId(workspace);
  await db
    .collection<PresetDocument>(PRESETS_COLLECTION)
    .updateOne({ _id: workspace._id, organizationId: orgId }, { $set: { ownerId: newOwnerId, updatedAt: new Date() } });
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "preset.owner_transfer",
      resourceType: "preset",
      resourceId: workspace._id,
      before: { ownerId: previousOwnerId.toString() },
      after: { ownerId: newOwnerId.toString(), reason },
      headers: ctx.headers,
    }),
  );
  if (!newOwnerId.equals(ctx.actorId)) {
    await new NotificationService(db, orgId).publish({
      eventType: "workspace.owner_changed",
      title: "You own a workspace",
      message:
        reason === "owner_left"
          ? `${workspace.name} is now yours because its owner left the organization.`
          : `${workspace.name} was transferred to you.`,
      href: `/app/workspaces/${workspace._id}`,
      severity: "info",
      recipients: [newOwnerId],
      data: { presetId: workspace._id.toString(), ownerId: newOwnerId.toString(), reason },
    });
  }
}

/** Hands a workspace to another active member who can see it. */
export async function transferWorkspaceOwner(
  db: Db,
  orgId: ObjectId,
  workspaceId: ObjectId,
  newOwnerId: ObjectId,
  ctx: OwnerContext,
): Promise<ObjectId> {
  const workspace = await findWorkspace(db, orgId, workspaceId);
  if (!(await canTransfer(db, orgId, workspace, ctx.actorId))) {
    throw new WorkspaceOwnerError("Only the owner or an admin can transfer this workspace.", "FORBIDDEN");
  }
  if (workspaceOwnerId(workspace).equals(newOwnerId)) return newOwnerId;
  const memberships = await activeMemberships(db, orgId, newOwnerId);
  if (!canSeeWorkspace(memberships, workspace)) {
    throw new WorkspaceOwnerError("The new owner must be an active member who can see this workspace.", "INVALID_OWNER");
  }
  await setOwner(db, orgId, workspace, newOwnerId, ctx, "transfer");
  return newOwnerId;
}

/**
 * When someone leaves the organization, the workspaces they own move to whoever removed them,
 * so no production decision is left without an owner. Returns how many moved.
 */
export async function reassignWorkspacesOfDepartedMember(
  db: Db,
  orgId: ObjectId,
  departedUserId: ObjectId,
  ctx: OwnerContext,
): Promise<number> {
  if (departedUserId.equals(ctx.actorId)) return 0;
  if ((await activeMemberships(db, orgId, departedUserId)).length > 0) return 0;
  const owned = await db
    .collection<PresetDocument>(PRESETS_COLLECTION)
    .find({
      organizationId: orgId,
      presetKind: "workspace",
      $or: [{ ownerId: departedUserId }, { ownerId: { $exists: false }, createdBy: departedUserId }],
    })
    .toArray();
  for (const workspace of owned) await setOwner(db, orgId, workspace, ctx.actorId, ctx, "owner_left");
  return owned.length;
}

export interface OwnerProfile {
  userId: string;
  name: string | null;
  email: string | null;
}

/** The current owner and the active members who could take the workspace over. */
export async function workspaceOwnership(
  db: Db,
  orgId: ObjectId,
  workspaceId: ObjectId,
): Promise<{ owner: OwnerProfile; candidates: OwnerProfile[] }> {
  const workspace = await findWorkspace(db, orgId, workspaceId);
  const ownerId = workspaceOwnerId(workspace);
  const memberships = await db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({ organizationId: orgId, ...ACTIVE })
    .toArray();
  const byUser = new Map<string, MembershipDocument[]>();
  for (const m of memberships) byUser.set(m.userId.toString(), [...(byUser.get(m.userId.toString()) ?? []), m]);
  const eligible = [...byUser.entries()].filter(([, own]) => canSeeWorkspace(own, workspace)).map(([id]) => id);
  const ids = [...new Set([ownerId.toString(), ...eligible])];
  const users = await db
    .collection<{ _id: ObjectId; name?: string; email?: string }>(AUTH_COLLECTIONS.users)
    .find({ _id: { $in: ids.map((id) => new ObjectId(id)) } }, { projection: { name: 1, email: 1 } })
    .toArray();
  const profile = (id: string): OwnerProfile => {
    const user = users.find((u) => u._id.toString() === id);
    return { userId: id, name: user?.name?.trim() || null, email: user?.email?.trim() || null };
  };
  return {
    owner: profile(ownerId.toString()),
    candidates: eligible
      .filter((id) => id !== ownerId.toString())
      .map(profile)
      .sort((a, b) => (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "")),
  };
}
