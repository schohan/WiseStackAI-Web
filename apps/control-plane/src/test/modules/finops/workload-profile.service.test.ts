import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../helpers/mongodb";
import { WorkloadProfileValidationError } from "../../../lib/features/finops/workflows/portfolio/cost-projection.schema";
import { WorkloadProfileService } from "../../../lib/features/finops/workflows/portfolio/workload-profile.service";

let db: Db;
let orgId: ObjectId;
let teamId: ObjectId;
let workspaceId: ObjectId;
const actorId = new ObjectId();
const scenarios = {
  base: {
    requestsPerPeriod: 1_000,
    requestPeriod: "month" as const,
    inputTokensPerRequest: 500,
    outputTokensPerRequest: 100,
    daysPerMonth: 30,
  },
};

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  teamId = new ObjectId();
  workspaceId = new ObjectId();
  await db.collection("organizations").insertOne({
    _id: orgId,
    name: "FinOps test",
    plan: "enterprise",
  });
  await db.collection("teams").insertOne({
    _id: teamId,
    organizationId: orgId,
    name: "FinOps",
  });
  await db.collection("presets").insertOne({
    _id: workspaceId,
    organizationId: orgId,
    teamId,
    name: "Support assistant",
  });
});

describe("WorkloadProfileService", () => {
  it("resolves workspace, team, then organization profile precedence", async () => {
    const service = new WorkloadProfileService(db, orgId);
    await service.upsert(
      { scope: "organization", name: "Org default", scenarios },
      actorId,
    );
    await service.upsert(
      {
        scope: "team",
        teamId: teamId.toString(),
        name: "Team default",
        scenarios,
      },
      actorId,
    );
    const effective = await service.getEffective({
      teamId: teamId.toString(),
      workspaceId: workspaceId.toString(),
    });

    expect(effective?.name).toBe("Team default");

    await service.upsert(
      {
        scope: "workspace",
        workspaceId: workspaceId.toString(),
        name: "Workspace workload",
        scenarios,
      },
      actorId,
    );
    expect(
      (await service.getEffective({ workspaceId: workspaceId.toString() }))?.name,
    ).toBe("Workspace workload");
  });

  it("reads the workspace profile when the requested team does not own the workspace", async () => {
    const service = new WorkloadProfileService(db, orgId);
    await service.upsert(
      {
        scope: "workspace",
        workspaceId: workspaceId.toString(),
        name: "Workspace workload",
        scenarios,
      },
      actorId,
    );

    const effective = await service.getEffective({
      teamId: new ObjectId().toString(),
      workspaceId: workspaceId.toString(),
    });

    expect(effective?.name).toBe("Workspace workload");
  });

  it("rejects a write when the team does not own the workspace", async () => {
    const otherTeamId = new ObjectId();
    await db.collection("teams").insertOne({
      _id: otherTeamId,
      organizationId: orgId,
      name: "Other",
    });
    const service = new WorkloadProfileService(db, orgId);

    await expect(
      service.upsert(
        {
          scope: "workspace",
          teamId: otherTeamId.toString(),
          workspaceId: workspaceId.toString(),
          name: "Wrong team",
          scenarios,
        },
        actorId,
      ),
    ).rejects.toBeInstanceOf(WorkloadProfileValidationError);
  });

  it("does not resolve a profile from another tenant", async () => {
    const service = new WorkloadProfileService(db, new ObjectId());
    await expect(
      service.getEffective({ workspaceId: workspaceId.toString() }),
    ).resolves.toBeNull();
  });
});
