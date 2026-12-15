import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../../test/helpers/mongodb.js";
import { teamsUserCanAddMembers } from "./team-member-access.js";

let db: Db;

const orgId = new ObjectId();
const creatorId = new ObjectId();
const adminId = new ObjectId();
const teammateId = new ObjectId();
const outsiderId = new ObjectId();
const ownTeamId = new ObjectId();
const otherTeamId = new ObjectId();
const orgAdminRoleId = new ObjectId();
const orgMemberRoleId = new ObjectId();
const teamAdminRoleId = new ObjectId();
const teamMemberRoleId = new ObjectId();
const invitePermissionId = new ObjectId();

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  await db.collection("permissions").insertOne({
    _id: invitePermissionId,
    key: "member.invite",
  });
  await db.collection("roles").insertMany([
    { _id: orgAdminRoleId, name: "org_admin", scope: "organization" },
    { _id: orgMemberRoleId, name: "org_member", scope: "organization" },
    { _id: teamAdminRoleId, name: "team_admin", scope: "team" },
    { _id: teamMemberRoleId, name: "team_member", scope: "team" },
  ]);
  await db.collection("rolePermissions").insertMany([
    { roleId: orgAdminRoleId, permissionId: invitePermissionId },
    { roleId: teamAdminRoleId, permissionId: invitePermissionId },
  ]);
  await db.collection("teams").insertMany([
    {
      _id: ownTeamId,
      organizationId: orgId,
      name: "Research",
      createdBy: creatorId,
    },
    {
      _id: otherTeamId,
      organizationId: orgId,
      name: "General",
      createdBy: adminId,
    },
  ]);
  await db.collection("memberships").insertMany([
    {
      userId: creatorId,
      organizationId: orgId,
      teamId: null,
      roleId: orgMemberRoleId,
      status: "active",
    },
    {
      userId: creatorId,
      organizationId: orgId,
      teamId: ownTeamId,
      roleId: teamAdminRoleId,
      status: "active",
    },
    {
      userId: adminId,
      organizationId: orgId,
      teamId: null,
      roleId: orgAdminRoleId,
      status: "active",
    },
    {
      userId: teammateId,
      organizationId: orgId,
      teamId: null,
      roleId: orgMemberRoleId,
      status: "active",
    },
    {
      userId: teammateId,
      organizationId: orgId,
      teamId: ownTeamId,
      roleId: teamMemberRoleId,
      status: "active",
    },
  ]);
});

const teams = [
  { _id: ownTeamId, createdBy: creatorId },
  { _id: otherTeamId, createdBy: adminId },
];

describe("teamsUserCanAddMembers", () => {
  it("lets a team creator add members only to the team they created", async () => {
    const access = await teamsUserCanAddMembers(db, creatorId, orgId, teams);

    expect(access.get(ownTeamId.toString())).toBe(true);
    expect(access.get(otherTeamId.toString())).toBe(false);
  });

  it("lets the creator add members even without a team admin membership", async () => {
    await db.collection("memberships").deleteOne({
      userId: creatorId,
      teamId: ownTeamId,
    });

    const access = await teamsUserCanAddMembers(db, creatorId, orgId, teams);

    expect(access.get(ownTeamId.toString())).toBe(true);
    expect(access.get(otherTeamId.toString())).toBe(false);
  });

  it("lets an org admin add members to every team", async () => {
    const access = await teamsUserCanAddMembers(db, adminId, orgId, teams);

    expect(access.get(ownTeamId.toString())).toBe(true);
    expect(access.get(otherTeamId.toString())).toBe(true);
  });

  it("does not let a team member add people", async () => {
    const access = await teamsUserCanAddMembers(db, teammateId, orgId, teams);

    expect(access.get(ownTeamId.toString())).toBe(false);
    expect(access.get(otherTeamId.toString())).toBe(false);
  });

  it("does not let someone outside the organization add people", async () => {
    const access = await teamsUserCanAddMembers(db, outsiderId, orgId, teams);

    expect(access.get(ownTeamId.toString())).toBe(false);
    expect(access.get(otherTeamId.toString())).toBe(false);
  });
});
