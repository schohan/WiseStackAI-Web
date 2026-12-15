import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../helpers/mongodb";
import { ProjectRepository } from "../../../lib/modules/projects/project.repository";

describe("ProjectRepository.findAccessible", () => {
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const creatorId = new ObjectId();
  const otherUserId = new ObjectId();

  beforeAll(async () => {
    db = await setupTestDb();
  });

  afterAll(async () => {
    await teardownTestDb();
  });

  beforeEach(async () => {
    await clearTestDb();
    const repo = new ProjectRepository(db, orgId);
    await repo.create(
      {
        teamId: teamId.toString(),
        name: "Stock Researcher",
        visibility: "private",
      },
      creatorId,
    );
    await repo.create(
      {
        teamId: teamId.toString(),
        name: "Shared Team Project",
        visibility: "team",
      },
      creatorId,
    );
    await repo.create(
      {
        teamId: teamId.toString(),
        name: "Org Project",
        visibility: "org",
      },
      otherUserId,
    );
  });

  it("hides another user's private project from the team list", async () => {
    const repo = new ProjectRepository(db, orgId);
    const listed = await repo.findAccessible(teamId, { userId: otherUserId });
    const names = listed.map((project) => project.name).sort();

    expect(names).toEqual(["Org Project", "Shared Team Project"]);
  });

  it("includes the creator's private project in the team list", async () => {
    const repo = new ProjectRepository(db, orgId);
    const listed = await repo.findAccessible(teamId, { userId: creatorId });
    const names = listed.map((project) => project.name).sort();

    expect(names).toEqual([
      "Org Project",
      "Shared Team Project",
      "Stock Researcher",
    ]);
  });

  it("excludes private projects when no viewer is provided", async () => {
    const repo = new ProjectRepository(db, orgId);
    const listed = await repo.findAccessible(teamId);
    const names = listed.map((project) => project.name).sort();

    expect(names).toEqual(["Org Project", "Shared Team Project"]);
  });
});
