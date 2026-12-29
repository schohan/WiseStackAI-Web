import { type Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../auth/auth.schema";
import { createAuditEntry } from "../audit/audit.helper";
import { AuditLogRepository } from "../audit/audit.repository";
import { MEMBERSHIPS_COLLECTION, MEMBERSHIP_STATUS, type MembershipDocument } from "../membership/membership.schema";
import { NotificationService } from "../notification/notification.service";
import { PROJECTS_COLLECTION, type ProjectDocument } from "./project.schema";

/**
 * Project ownership. The owner answers for the project: decisions, drift alerts and
 * approvals route to them. Projects created before owners existed fall back to their creator.
 */

export class ProjectOwnerError extends Error {
  constructor(
    message: string,
    readonly code: "NOT_FOUND" | "FORBIDDEN" | "INVALID_OWNER",
  ) {
    super(message);
    this.name = "ProjectOwnerError";
  }
}

interface OwnerContext {
  actorId: ObjectId;
  headers: Headers;
}

export function projectOwnerId(project: Pick<ProjectDocument, "ownerId" | "createdBy">): ObjectId {
  return project.ownerId ?? project.createdBy;
}

/** Mongo filter for projects this user owns, with the same creator fallback as projectOwnerId. */
export function ownedByFilter(userId: ObjectId): Record<string, unknown> {
  return { $or: [{ ownerId: userId }, { ownerId: null, createdBy: userId }] };
}

const ACTIVE = { $or: [{ status: MEMBERSHIP_STATUS.active }, { status: { $exists: false } }] };

async function activeMemberships(db: Db, orgId: ObjectId, userId: ObjectId): Promise<MembershipDocument[]> {
  return db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({ organizationId: orgId, userId, ...ACTIVE })
    .toArray();
}

/** Org-level members see every project; team members see their team's projects. */
function canSeeProject(memberships: MembershipDocument[], project: Pick<ProjectDocument, "teamId">): boolean {
  return memberships.some((m) => !m.teamId || (project.teamId !== null && m.teamId.equals(project.teamId)));
}

async function roleNames(db: Db, memberships: MembershipDocument[]): Promise<Map<string, string>> {
  const roles = await db
    .collection<{ _id: ObjectId; name: string }>("roles")
    .find({ _id: { $in: memberships.map((m) => m.roleId) } }, { projection: { name: 1 } })
    .toArray();
  return new Map(roles.map((role) => [role._id.toString(), role.name]));
}

/** The owner, org admins, and team admins of the project's team: who may transfer the project or set its pass mark. */
export async function canAdministerProject(db: Db, orgId: ObjectId, project: ProjectDocument, actorId: ObjectId): Promise<boolean> {
  if (projectOwnerId(project).equals(actorId)) return true;
  const memberships = await activeMemberships(db, orgId, actorId);
  const names = await roleNames(db, memberships);
  return memberships.some((m) => {
    const role = names.get(m.roleId.toString());
    if (role === "org_admin" || role === "superadmin") return true;
    return role === "team_admin" && project.teamId !== null && m.teamId?.equals(project.teamId) === true;
  });
}

async function findProject(db: Db, orgId: ObjectId, projectId: ObjectId): Promise<ProjectDocument> {
  const project = await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .findOne({ _id: projectId, organizationId: orgId });
  if (!project) throw new ProjectOwnerError("Project not found", "NOT_FOUND");
  return project;
}

async function setOwner(
  db: Db,
  orgId: ObjectId,
  project: ProjectDocument,
  newOwnerId: ObjectId,
  ctx: OwnerContext,
  reason: "transfer" | "owner_left",
): Promise<void> {
  const previousOwnerId = projectOwnerId(project);
  await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .updateOne({ _id: project._id, organizationId: orgId }, { $set: { ownerId: newOwnerId, updatedAt: new Date() } });
  await new AuditLogRepository(db).log(
    createAuditEntry({
      organizationId: orgId,
      actor: { userId: ctx.actorId, type: "user" },
      action: "project.owner_transfer",
      resourceType: "project",
      resourceId: project._id,
      before: { ownerId: previousOwnerId.toString() },
      after: { ownerId: newOwnerId.toString(), reason },
      headers: ctx.headers,
    }),
  );
  if (!newOwnerId.equals(ctx.actorId)) {
    await new NotificationService(db, orgId).publish({
      eventType: "project.owner_changed",
      title: "You own a project",
      message:
        reason === "owner_left"
          ? `${project.name} is now yours because its owner left the organization.`
          : `${project.name} was transferred to you.`,
      href: `/app/projects/${project._id}`,
      severity: "info",
      recipients: [newOwnerId],
      data: { projectId: project._id.toString(), ownerId: newOwnerId.toString(), reason },
    });
  }
}

/** Hands a project to another active member who can see it. */
export async function transferProjectOwner(
  db: Db,
  orgId: ObjectId,
  projectId: ObjectId,
  newOwnerId: ObjectId,
  ctx: OwnerContext,
): Promise<ObjectId> {
  const project = await findProject(db, orgId, projectId);
  if (!(await canAdministerProject(db, orgId, project, ctx.actorId))) {
    throw new ProjectOwnerError("Only the owner or an admin can transfer this project.", "FORBIDDEN");
  }
  if (projectOwnerId(project).equals(newOwnerId)) return newOwnerId;
  const memberships = await activeMemberships(db, orgId, newOwnerId);
  if (!canSeeProject(memberships, project)) {
    throw new ProjectOwnerError("The new owner must be an active member who can see this project.", "INVALID_OWNER");
  }
  await setOwner(db, orgId, project, newOwnerId, ctx, "transfer");
  return newOwnerId;
}

/**
 * When someone leaves the organization, the projects they own move to whoever removed them,
 * so no production decision is left without an owner. Returns how many moved.
 */
export async function reassignProjectsOfDepartedMember(
  db: Db,
  orgId: ObjectId,
  departedUserId: ObjectId,
  ctx: OwnerContext,
): Promise<number> {
  if (departedUserId.equals(ctx.actorId)) return 0;
  if ((await activeMemberships(db, orgId, departedUserId)).length > 0) return 0;
  const owned = await db
    .collection<ProjectDocument>(PROJECTS_COLLECTION)
    .find({
      organizationId: orgId,
      $or: [{ ownerId: departedUserId }, { ownerId: { $exists: false }, createdBy: departedUserId }],
    })
    .toArray();
  for (const project of owned) await setOwner(db, orgId, project, ctx.actorId, ctx, "owner_left");
  return owned.length;
}

export interface OwnerProfile {
  userId: string;
  name: string | null;
  email: string | null;
}

/** The current owner and the active members who could take the project over. */
export async function projectOwnership(
  db: Db,
  orgId: ObjectId,
  projectId: ObjectId,
  actorId?: ObjectId,
): Promise<{ owner: OwnerProfile; candidates: OwnerProfile[]; canTransfer: boolean }> {
  const project = await findProject(db, orgId, projectId);
  const actorCanTransfer = actorId ? await canAdministerProject(db, orgId, project, actorId) : false;
  const ownerId = projectOwnerId(project);
  const memberships = await db
    .collection<MembershipDocument>(MEMBERSHIPS_COLLECTION)
    .find({ organizationId: orgId, ...ACTIVE })
    .toArray();
  const byUser = new Map<string, MembershipDocument[]>();
  for (const m of memberships) byUser.set(m.userId.toString(), [...(byUser.get(m.userId.toString()) ?? []), m]);
  const eligible = [...byUser.entries()].filter(([, own]) => canSeeProject(own, project)).map(([id]) => id);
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
    canTransfer: actorCanTransfer,
    candidates: eligible
      .filter((id) => id !== ownerId.toString())
      .map(profile)
      .sort((a, b) => (a.name ?? a.email ?? "").localeCompare(b.name ?? b.email ?? "")),
  };
}
