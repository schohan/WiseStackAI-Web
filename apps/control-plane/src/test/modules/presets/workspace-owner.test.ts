import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import {
  reassignWorkspacesOfDepartedMember,
  transferWorkspaceOwner,
  WorkspaceOwnerError,
  workspaceOwnership,
} from "../../../lib/modules/presets/workspace-owner.js";
import { MembershipService } from "../../../lib/modules/membership/membership.service.js";
import { approversFor, uniqueIds, workspaceOwnerFor } from "../../../lib/modules/notification/notification-recipients.js";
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
const workspaceId = new ObjectId();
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
  await db.collection("presets").insertOne({
    _id: workspaceId,
    organizationId: orgId,
    teamId: teamA,
    presetKind: "workspace",
    name: "Support bot",
    visibility: "team",
    requirements: { taskType: "general" },
    createdBy: people.creator,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

describe("workspace ownership", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    await seed(getTestDb());
  });

  it("falls back to the creator, and lists members who can see the workspace as candidates", async () => {
    const { owner, candidates } = await workspaceOwnership(getTestDb(), orgId, workspaceId);
    expect(owner).toMatchObject({ userId: people.creator.toString(), name: "creator" });
    expect(candidates.map((person) => person.name)).toEqual(["admin", "teamAdmin", "teamMate"]);
  });

  it("lets the owner, a team admin or an org admin transfer, but not other members", async () => {
    const db = getTestDb();
    await expect(
      transferWorkspaceOwner(db, orgId, workspaceId, people.teamMate, { actorId: people.otherTeam, headers }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      transferWorkspaceOwner(db, orgId, workspaceId, people.teamMate, { actorId: people.teamMate, headers }),
    ).rejects.toBeInstanceOf(WorkspaceOwnerError);

    await transferWorkspaceOwner(db, orgId, workspaceId, people.teamMate, { actorId: people.creator, headers });
    await transferWorkspaceOwner(db, orgId, workspaceId, people.teamAdmin, { actorId: people.teamAdmin, headers });
    await transferWorkspaceOwner(db, orgId, workspaceId, people.creator, { actorId: people.admin, headers });
    expect((await db.collection("presets").findOne({ _id: workspaceId }))?.ownerId).toEqual(people.creator);

    const audits = await db.collection("auditLogs").countDocuments({ action: "preset.owner_transfer", resourceId: workspaceId });
    expect(audits).toBe(3);
    // The new owner hears about it, unless they made the change themselves.
    const told = await db.collection("notifications").find({ eventType: "workspace.owner_changed" }).toArray();
    expect(told.map((n) => n.userId.toString()).sort()).toEqual([people.creator, people.teamMate].map(String).sort());
  });

  it("refuses an owner who can't see the workspace", async () => {
    const db = getTestDb();
    await expect(
      transferWorkspaceOwner(db, orgId, workspaceId, people.otherTeam, { actorId: people.admin, headers }),
    ).rejects.toMatchObject({ code: "INVALID_OWNER" });
    await expect(
      transferWorkspaceOwner(db, orgId, workspaceId, people.outsider, { actorId: people.admin, headers }),
    ).rejects.toMatchObject({ code: "INVALID_OWNER" });
  });

  it("moves a departed owner's workspaces to whoever removed them", async () => {
    const db = getTestDb();
    const membership = await db.collection("memberships").findOne({ userId: people.creator });
    await new MembershipService(db, orgId).deactivateMember(membership!._id, { actorId: people.admin, headers });
    expect((await db.collection("presets").findOne({ _id: workspaceId }))?.ownerId).toEqual(people.admin);
    const audit = await db.collection("auditLogs").findOne({ action: "preset.owner_transfer" });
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
    expect((await db.collection("presets").findOne({ _id: workspaceId }))?.ownerId).toBeUndefined();
    expect(await reassignWorkspacesOfDepartedMember(db, orgId, people.creator, { actorId: people.admin, headers })).toBe(0);
  });
});

describe("notification recipients", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(async () => {
    await clearTestDb();
    await seed(getTestDb());
  });

  it("finds approvers at org level and in the workspace's team only", async () => {
    const approvers = await approversFor(getTestDb(), orgId, teamA);
    expect(approvers.map(String).sort()).toEqual([people.admin, people.teamAdmin].map(String).sort());
    expect((await approversFor(getTestDb(), orgId, null)).map(String)).toEqual([people.admin.toString()]);
    expect((await workspaceOwnerFor(getTestDb(), orgId, workspaceId)).map(String)).toEqual([people.creator.toString()]);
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
