import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import {
  reassignProjectsOfDepartedMember,
  transferProjectOwner,
  ProjectOwnerError,
  projectOwnership,
} from "../../../lib/modules/projects/project-owner.js";
import { findAccessibleProject } from "../../../lib/modules/projects/project-access.js";
import { ProjectRepository } from "../../../lib/modules/projects/project.repository.js";
import { MembershipService } from "../../../lib/modules/membership/membership.service.js";
import { approversFor, uniqueIds, projectOwnerFor } from "../../../lib/modules/notification/notification-recipients.js";
import { NotificationService } from "../../../lib/modules/notification/notification.service.js";
import { setMutedEventTypes } from "../../../lib/modules/notification/notification-preferences.js";

const orgId = new ObjectId();
const teamA = new ObjectId();
const teamB = new ObjectId();
const roles = { org_admin: new ObjectId(), org_member: new ObjectId(), team_admin: new ObjectId(), team_member: new ObjectId() };
const people = {
  admin: new ObjectId(),
  creator: new ObjectId(),
  teamAdmin: new ObjectId(),
  teamMate: new ObjectId(),
  otherTeam: new ObjectId(),
  outsider: new ObjectId(),
};
const projectId = new ObjectId();
const headers = new Headers();

async function seed(db: Db) {
  const approve = new ObjectId();
  await db.collection("permissions").insertOne({ _id: approve, key: "benchmark.approve" });
  await db.collection("roles").insertMany(Object.entries(roles).map(([name, _id]) => ({ _id, name })));
  // org_admin and team_admin can approve decisions; members can't.
  await db.collection("rolePermissions").insertMany([
    { roleId: roles.org_admin, permissionId: approve },
    { roleId: roles.team_admin, permissionId: approve },
  ]);
  const membership = (userId: ObjectId, roleId: ObjectId, teamId: ObjectId | null) => ({
    _id: new ObjectId(),
    organizationId: orgId,
    userId,
    roleId,
    teamId,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection("memberships").insertMany([
    membership(people.admin, roles.org_admin, null),
    membership(people.creator, roles.team_member, teamA),
    membership(people.teamAdmin, roles.team_admin, teamA),
    membership(people.teamMate, roles.team_member, teamA),
    membership(people.otherTeam, roles.team_admin, teamB),
  ]);
  await db.collection("users").insertMany(
    Object.entries(people).map(([name, _id]) => ({ _id, name, email: `${name}@example.com` })),
  );
  await db.collection("projects").insertOne({
    _id: projectId,
    organizationId: orgId,
    teamId: teamA,
    name: "Support bot",
    visibility: "team",
    requirements: { taskType: "general" },
    createdBy: people.creator,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

describe("project ownership", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    await seed(getTestDb());
  });

  it("falls back to the creator, and lists members who can see the project as candidates", async () => {
    const { owner, candidates } = await projectOwnership(getTestDb(), orgId, projectId);
    expect(owner).toMatchObject({ userId: people.creator.toString(), name: "creator" });
    expect(candidates.map((person) => person.name)).toEqual(["admin", "teamAdmin", "teamMate"]);
  });

  it("lets the owner, a team admin or an org admin transfer, but not other members", async () => {
    const db = getTestDb();
    await expect(
      transferProjectOwner(db, orgId, projectId, people.teamMate, { actorId: people.otherTeam, headers }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      transferProjectOwner(db, orgId, projectId, people.teamMate, { actorId: people.teamMate, headers }),
    ).rejects.toBeInstanceOf(ProjectOwnerError);

    await transferProjectOwner(db, orgId, projectId, people.teamMate, { actorId: people.creator, headers });
    await transferProjectOwner(db, orgId, projectId, people.teamAdmin, { actorId: people.teamAdmin, headers });
    await transferProjectOwner(db, orgId, projectId, people.creator, { actorId: people.admin, headers });
    expect((await db.collection("projects").findOne({ _id: projectId }))?.ownerId).toEqual(people.creator);

    const audits = await db.collection("auditLogs").countDocuments({ action: "project.owner_transfer", resourceId: projectId });
    expect(audits).toBe(3);
    // The new owner hears about it, unless they made the change themselves.
    const told = await db.collection("notifications").find({ eventType: "project.owner_changed" }).toArray();
    expect(told.map((n) => n.userId.toString()).sort()).toEqual([people.creator, people.teamMate].map(String).sort());
  });

  it("tells each viewer whether they may transfer", async () => {
    const db = getTestDb();
    expect((await projectOwnership(db, orgId, projectId, people.creator)).canTransfer).toBe(true);
    expect((await projectOwnership(db, orgId, projectId, people.admin)).canTransfer).toBe(true);
    expect((await projectOwnership(db, orgId, projectId, people.teamMate)).canTransfer).toBe(false);
    expect((await projectOwnership(db, orgId, projectId)).canTransfer).toBe(false);
  });

  it("gives a private project to its new owner and takes it from the creator", async () => {
    const db = getTestDb();
    await db.collection("projects").updateOne({ _id: projectId }, { $set: { visibility: "private" } });
    await transferProjectOwner(db, orgId, projectId, people.teamMate, { actorId: people.creator, headers });

    expect(await findAccessibleProject(db, orgId, people.teamMate, projectId)).not.toBeNull();
    expect(await findAccessibleProject(db, orgId, people.creator, projectId)).toBeNull();

    const repo = new ProjectRepository(db, orgId);
    const visible = async (userId: ObjectId) =>
      (await repo.findAccessible(teamA, { userId })).map((project) => project._id.toString());
    expect(await visible(people.teamMate)).toContain(projectId.toString());
    expect(await visible(people.creator)).not.toContain(projectId.toString());
  });

  it("refuses an owner who can't see the project", async () => {
    const db = getTestDb();
    await expect(
      transferProjectOwner(db, orgId, projectId, people.otherTeam, { actorId: people.admin, headers }),
    ).rejects.toMatchObject({ code: "INVALID_OWNER" });
    await expect(
      transferProjectOwner(db, orgId, projectId, people.outsider, { actorId: people.admin, headers }),
    ).rejects.toMatchObject({ code: "INVALID_OWNER" });
  });

  it("moves a departed owner's projects to whoever removed them", async () => {
    const db = getTestDb();
    const membership = await db.collection("memberships").findOne({ userId: people.creator });
    await new MembershipService(db, orgId).deactivateMember(membership!._id, { actorId: people.admin, headers });
    expect((await db.collection("projects").findOne({ _id: projectId }))?.ownerId).toEqual(people.admin);
    const audit = await db.collection("auditLogs").findOne({ action: "project.owner_transfer" });
    expect(audit?.after).toMatchObject({ reason: "owner_left" });
  });

  it("leaves ownership alone while the owner still belongs to the org", async () => {
    const db = getTestDb();
    await db.collection("memberships").insertOne({
      _id: new ObjectId(), organizationId: orgId, userId: people.creator, roleId: roles.team_member, teamId: teamB,
      status: "active", createdAt: new Date(), updatedAt: new Date(),
    });
    const teamAMembership = await db.collection("memberships").findOne({ userId: people.creator, teamId: teamA });
    await new MembershipService(db, orgId).deactivateMember(teamAMembership!._id, { actorId: people.admin, headers });
    expect((await db.collection("projects").findOne({ _id: projectId }))?.ownerId).toBeUndefined();
    expect(await reassignProjectsOfDepartedMember(db, orgId, people.creator, { actorId: people.admin, headers })).toBe(0);
  });
});

describe("notification recipients", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    await seed(getTestDb());
  });

  it("finds approvers at org level and in the project's team only", async () => {
    const approvers = await approversFor(getTestDb(), orgId, teamA);
    expect(approvers.map(String).sort()).toEqual([people.admin, people.teamAdmin].map(String).sort());
    expect((await approversFor(getTestDb(), orgId, null)).map(String)).toEqual([people.admin.toString()]);
    expect((await projectOwnerFor(getTestDb(), orgId, projectId)).map(String)).toEqual([people.creator.toString()]);
  });

  it("de-duplicates and leaves out the person who acted", () => {
    const a = new ObjectId();
    const b = new ObjectId();
    expect(uniqueIds([a, b, a, null, undefined], [b])).toEqual([a]);
  });

  it("delivers only to the named recipients, honours mutes, and keeps mandatory deliveries", async () => {
    const db = getTestDb();
    await setMutedEventTypes(db, orgId, people.creator, ["benchmark.decision.proposed"]);
    await setMutedEventTypes(db, orgId, people.admin, ["benchmark.decision.proposed"]);
    await new NotificationService(db, orgId).publish({
      eventType: "benchmark.decision.proposed",
      title: "Needs approval",
      message: "m",
      href: "/x",
      severity: "warning",
      data: {},
      recipients: [people.admin, people.creator, people.teamAdmin],
      mandatoryRecipients: [people.admin],
    });
    const rows = await db.collection("notifications").find({}).toArray();
    // The creator muted it; the admin muted it too, but approvers can't mute a request to approve.
    expect(rows.map((row) => row.userId.toString()).sort()).toEqual([people.admin, people.teamAdmin].map(String).sort());
    const service = new NotificationService(db, orgId);
    expect(await service.unreadCount(people.admin)).toBe(1);
    expect(await service.markAllRead(people.admin)).toBe(1);
    expect(await service.unreadCount(people.admin)).toBe(0);
  });
});
