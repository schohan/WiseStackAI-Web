import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import type { Db, ObjectId } from "mongodb";
import { AUTH_COLLECTIONS } from "../../../lib/modules/auth/auth.schema.js";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { seed001Rbac } from "../../../lib/db/seeds/001-rbac.js";
import { seed002Superadmin } from "../../../lib/db/seeds/002-superadmin.js";
import { seed006SuperadminDefaultOrg } from "../../../lib/db/seeds/006-superadmin-default-org.js";
import { seed026SuperadminDefaultTeam } from "../../../lib/db/seeds/026-superadmin-default-team.js";
import { getAccessibleTeams } from "../../../lib/team-context.js";

const TEST_EMAIL = "admin@wisestackai.test";

let db: Db;

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  process.env.SUPERADMIN_EMAIL = TEST_EMAIL;
  process.env.SUPERADMIN_PASSWORD = "SuperSecure!Pass123";
  process.env.SUPERADMIN_NAME = "Test Superadmin";
  await seed001Rbac.run(db);
  await seed002Superadmin.run(db);
});

async function superadminId(): Promise<ObjectId> {
  const user = await db.collection(AUTH_COLLECTIONS.users).findOne({ email: TEST_EMAIL });
  return user!._id as ObjectId;
}

async function defaultOrgId(): Promise<ObjectId> {
  const org = await db.collection("organizations").findOne({ slug: "default" });
  return org!._id as ObjectId;
}

async function expectSuperadminOnGeneralTeam(): Promise<void> {
  const orgId = await defaultOrgId();
  const userId = await superadminId();

  const teams = await db.collection("teams").find({ organizationId: orgId }).toArray();
  expect(teams).toHaveLength(1);
  expect(teams[0].name).toBe("General");
  expect(teams[0].slug).toBe("general");
  expect(teams[0].createdBy).toEqual(userId);

  const teamAdmin = await db.collection("roles").findOne({ name: "team_admin" });
  const teamMemberships = await db
    .collection("memberships")
    .find({ userId, organizationId: orgId, teamId: teams[0]._id })
    .toArray();
  expect(teamMemberships).toHaveLength(1);
  expect(teamMemberships[0].roleId).toEqual(teamAdmin!._id);

  const accessible = await getAccessibleTeams(db, orgId, userId);
  expect(accessible.map((t) => t.name)).toEqual(["General"]);
}

describe("seed 006: superadmin default org", () => {
  it("creates the General team and makes the superadmin its team admin", async () => {
    await seed006SuperadminDefaultOrg.run(db);
    await expectSuperadminOnGeneralTeam();
  });

  it("does not duplicate the team or memberships when run twice", async () => {
    await seed006SuperadminDefaultOrg.run(db);
    await seed006SuperadminDefaultOrg.run(db);
    await expectSuperadminOnGeneralTeam();

    const memberships = await db
      .collection("memberships")
      .find({ userId: await superadminId(), organizationId: await defaultOrgId() })
      .toArray();
    expect(memberships).toHaveLength(2); // org admin + General team admin
  });

  it("leaves a team the superadmin already created alone", async () => {
    await seed006SuperadminDefaultOrg.run(db);
    const orgId = await defaultOrgId();
    const userId = await superadminId();
    // Simulate a database seeded before the team step, where the superadmin made their own team.
    await db.collection("teams").deleteMany({ organizationId: orgId });
    await db.collection("memberships").deleteMany({ organizationId: orgId, teamId: { $ne: null } });
    const now = new Date();
    const { insertedId } = await db.collection("teams").insertOne({
      organizationId: orgId,
      name: "Ops",
      slug: "ops",
      createdBy: userId,
      createdAt: now,
      updatedAt: now,
    });
    const teamAdmin = await db.collection("roles").findOne({ name: "team_admin" });
    await db.collection("memberships").insertOne({
      userId,
      organizationId: orgId,
      teamId: insertedId,
      roleId: teamAdmin!._id,
      createdAt: now,
      updatedAt: now,
    });

    await seed026SuperadminDefaultTeam.run(db);

    const teams = await db.collection("teams").find({ organizationId: orgId }).toArray();
    expect(teams.map((t) => t.name)).toEqual(["Ops"]);
  });
});

describe("seed 026: backfill the superadmin's team", () => {
  it("adds the General team to a Default org that has none", async () => {
    await seed006SuperadminDefaultOrg.run(db);
    const orgId = await defaultOrgId();
    // Simulate a database seeded before seed 006 created the team.
    await db.collection("teams").deleteMany({ organizationId: orgId });
    await db.collection("memberships").deleteMany({ organizationId: orgId, teamId: { $ne: null } });

    await seed026SuperadminDefaultTeam.run(db);
    await expectSuperadminOnGeneralTeam();
  });
});
