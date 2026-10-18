import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { GoldenDatasetService } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service.js";
import {
  DatasetLimitError,
  SampleAlreadyImportedError,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";

let db: Db;
let orgIdFree: ObjectId;
let orgIdTeam: ObjectId;
let teamId: ObjectId;

const ctx = {
  headers: new Headers(),
  actorId: new ObjectId(),
};

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgIdFree = new ObjectId();
  orgIdTeam = new ObjectId();
  teamId = new ObjectId();
  await db.collection("organizations").insertMany([
    {
      _id: orgIdFree,
      plan: "free",
      name: "Free Org",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
    {
      _id: orgIdTeam,
      plan: "team",
      name: "Team Org",
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ]);
});

describe("GoldenDatasetService.importSample", () => {
  it("free tier: first sample import succeeds with carve-out", async () => {
    const svc = new GoldenDatasetService(db, orgIdFree);
    const doc = await svc.importSample(
      { sampleId: "CONTENT_MODERATION", teamId: teamId.toString() },
      ctx,
    );
    expect(doc.isSample).toBe(true);
    expect(doc.sampleId).toBe("CONTENT_MODERATION");
    expect(doc.name).toContain("Content Moderation");
  });

  it("free tier: second sample import hits dataset limit", async () => {
    const svc = new GoldenDatasetService(db, orgIdFree);
    await svc.importSample(
      { sampleId: "CONTENT_MODERATION", teamId: teamId.toString() },
      ctx,
    );
    await expect(
      svc.importSample(
        { sampleId: "PII_DETECTION", teamId: teamId.toString() },
        ctx,
      ),
    ).rejects.toThrow(DatasetLimitError);
  });

  it("rejects duplicate sampleId for same org", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    await svc.importSample(
      { sampleId: "DOC_QA", teamId: teamId.toString() },
      ctx,
    );
    await expect(
      svc.importSample(
        { sampleId: "DOC_QA", teamId: teamId.toString() },
        ctx,
      ),
    ).rejects.toThrow(SampleAlreadyImportedError);
  });

  it("team tier: cannot exceed dataset cap including sample import", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    for (let i = 0; i < 5; i++) {
      await svc.createDataset(
        {
          teamId: teamId.toString(),
          name: `Upload-${i}`,
          format: "json",
        },
        [{ input: "x", expectedOutput: "y" }],
        ctx,
      );
    }
    await expect(
      svc.importSample(
        { sampleId: "TOPIC_CLASSIFICATION", teamId: teamId.toString() },
        ctx,
      ),
    ).rejects.toThrow(DatasetLimitError);
  });

  it("team tier: sample import allowed when under cap", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    for (let i = 0; i < 4; i++) {
      await svc.createDataset(
        {
          teamId: teamId.toString(),
          name: `Only-${i}`,
          format: "json",
        },
        [{ input: "x", expectedOutput: "y" }],
        ctx,
      );
    }
    const doc = await svc.importSample(
      { sampleId: "ENTITY_EXTRACTION", teamId: teamId.toString() },
      ctx,
    );
    expect(doc.isSample).toBe(true);
    expect(doc.sampleId).toBe("ENTITY_EXTRACTION");
  });
});
