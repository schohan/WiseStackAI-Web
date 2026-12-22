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
let projectId: ObjectId;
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
  projectId = new ObjectId();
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
  await db.collection("projects").insertOne({
    _id: projectId,
    organizationId: orgId,
    teamId,
    name: "Support assistant",
  });
});

describe("WorkloadProfileService", () => {
  it("resolves project, team, then organization profile precedence", async () => {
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
      projectId: projectId.toString(),
    });

    expect(effective?.name).toBe("Team default");

    await service.upsert(
      {
        scope: "project",
        projectId: projectId.toString(),
        name: "Project workload",
        scenarios,
      },
      actorId,
    );
    expect(
      (await service.getEffective({ projectId: projectId.toString() }))?.name,
    ).toBe("Project workload");
  });

  it("reads the project profile when the requested team does not own the project", async () => {
    const service = new WorkloadProfileService(db, orgId);
    await service.upsert(
      {
        scope: "project",
        projectId: projectId.toString(),
        name: "Project workload",
        scenarios,
      },
      actorId,
    );

    const effective = await service.getEffective({
      teamId: new ObjectId().toString(),
      projectId: projectId.toString(),
    });

    expect(effective?.name).toBe("Project workload");
  });

  it("rejects a write when the team does not own the project", async () => {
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
          scope: "project",
          teamId: otherTeamId.toString(),
          projectId: projectId.toString(),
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
      service.getEffective({ projectId: projectId.toString() }),
    ).resolves.toBeNull();
  });

  it("saves where each number came from, and drops it when new numbers come without it", async () => {
    const service = new WorkloadProfileService(db, orgId);
    const input = { scope: "organization" as const, name: "Org", scenarios };
    const sources = { requests: "estimate", inputTokens: "measured", outputTokens: "measured" } as const;
    expect((await service.upsert({ ...input, sources }, actorId)).sources).toEqual(sources);
    const usage = { requests: "usage", inputTokens: "usage", outputTokens: "estimate" } as const;
    expect((await service.upsert({ ...input, sources: usage }, actorId)).sources).toEqual(usage);
    expect((await service.upsert(input, actorId)).sources).toBeUndefined();
    await expect(
      service.upsert({ ...input, sources: { ...sources, requests: "measured" as never } }, actorId),
    ).rejects.toThrow("sources.requests is invalid");
  });

  it("rejects a range that does not contain the expected volume", async () => {
    const service = new WorkloadProfileService(db, orgId);
    const at = (requestsPerPeriod: number) => ({ ...scenarios.base, requestsPerPeriod });
    const save = (range: object) =>
      service.upsert({ scope: "organization", name: "Org", scenarios: { ...scenarios, ...range } }, actorId);
    await expect(save({ low: at(1_001) })).rejects.toThrow("low request volume");
    await expect(save({ high: at(999) })).rejects.toThrow("high request volume");
    expect((await save({ low: at(500), high: at(5_000) })).scenarios.high?.requestsPerPeriod).toBe(5_000);
  });
});
