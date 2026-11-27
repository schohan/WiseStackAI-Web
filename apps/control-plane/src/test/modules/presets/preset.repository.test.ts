import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../helpers/mongodb";
import { PresetRepository } from "../../../lib/modules/presets/preset.repository";

describe("PresetRepository.findAccessible", () => {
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
    const repo = new PresetRepository(db, orgId);
    await repo.create(
      {
        teamId: teamId.toString(),
        presetKind: "workspace",
        name: "Stock Researcher",
        visibility: "private",
      },
      creatorId,
    );
    await repo.create(
      {
        teamId: teamId.toString(),
        presetKind: "workspace",
        name: "Shared Team Workspace",
        visibility: "team",
      },
      creatorId,
    );
    await repo.create(
      {
        teamId: teamId.toString(),
        presetKind: "workspace",
        name: "Org Workspace",
        visibility: "org",
      },
      otherUserId,
    );
  });

  it("hides another user's private workspace from the team list", async () => {
    const repo = new PresetRepository(db, orgId);
    const listed = await repo.findAccessible(teamId, { userId: otherUserId });
    const names = listed.map((preset) => preset.name).sort();

    expect(names).toEqual(["Org Workspace", "Shared Team Workspace"]);
  });

  it("includes the creator's private workspace in the team list", async () => {
    const repo = new PresetRepository(db, orgId);
    const listed = await repo.findAccessible(teamId, { userId: creatorId });
    const names = listed.map((preset) => preset.name).sort();

    expect(names).toEqual([
      "Org Workspace",
      "Shared Team Workspace",
      "Stock Researcher",
    ]);
  });

  it("excludes private workspaces when no viewer is provided", async () => {
    const repo = new PresetRepository(db, orgId);
    const listed = await repo.findAccessible(teamId);
    const names = listed.map((preset) => preset.name).sort();

    expect(names).toEqual(["Org Workspace", "Shared Team Workspace"]);
  });
});
