import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { clearTestDb, getTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { effectiveLimitsForOrg, limitReached } from "../../../lib/features/billing/workflows/accounts/effective-limits.js";
import { TeamService } from "../../../lib/modules/teams/team.service.js";
import { TeamLimitError } from "../../../lib/modules/teams/team.schema.js";

const ctx = { actorId: new ObjectId(), headers: new Headers() };

async function seedOrg(plan: string, limits?: Record<string, number>) {
  const db = getTestDb();
  const orgId = new ObjectId();
  await db.collection("organizations").insertOne({ _id: orgId, name: "Limits org", slug: `limits-${orgId}`, plan });
  if (limits) await db.collection("billingAccounts").insertOne({ organizationId: orgId, plan, limits });
  await db.collection("roles").updateOne({ name: "team_admin" }, { $set: { name: "team_admin", permissions: [] } }, { upsert: true });
  return { db, orgId };
}

describe("organisation limits come from billing", () => {
  beforeAll(setupTestDb, 60_000);
  afterAll(teardownTestDb);
  beforeEach(clearTestDb);

  it("gives every current plan unlimited teams and projects, including legacy plan ids", async () => {
    for (const plan of ["free", "starter", "growth", "enterprise", "team", "platform"]) {
      const { db, orgId } = await seedOrg(plan);
      const limits = await effectiveLimitsForOrg(db, orgId);
      expect([plan, limits.maxTeams, limits.maxProjectsPerTeam]).toEqual([plan, -1, -1]);
    }
  });

  it("applies a per-account override an admin set", async () => {
    const { db, orgId } = await seedOrg("starter", { maxTeams: 2 });
    expect((await effectiveLimitsForOrg(db, orgId)).maxTeams).toBe(2);

    const teams = new TeamService(db, orgId);
    await teams.createTeam({ name: "One" }, ctx);
    await teams.createTeam({ name: "Two" }, ctx);
    await expect(teams.createTeam({ name: "Three" }, ctx)).rejects.toBeInstanceOf(TeamLimitError);
  });

  it("lets a starter org create teams freely (the old per-plan map had no starter entry)", async () => {
    const { db, orgId } = await seedOrg("starter");
    const teams = new TeamService(db, orgId);
    for (const name of ["A", "B", "C", "D"]) await teams.createTeam({ name }, ctx);
    expect(await db.collection("teams").countDocuments({ organizationId: orgId })).toBe(4);
  });

  it("treats -1 as unlimited", () => {
    expect(limitReached(-1, 10_000)).toBe(false);
    expect(limitReached(2, 1)).toBe(false);
    expect(limitReached(2, 2)).toBe(true);
  });
});
