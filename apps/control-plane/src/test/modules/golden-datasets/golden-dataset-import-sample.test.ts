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
  type GoldenDatasetSample,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";

let db: Db;
let orgIdFree: ObjectId;
let orgIdTeam: ObjectId;
let teamId: ObjectId;

const ctx = {
  headers: new Headers(),
  actorId: new ObjectId(),
};

const uploadedSample: GoldenDatasetSample = {
  id: "uploaded-case-01",
  kind: "text_generation",
  input: { prompt: "x" },
  expected: { type: "equals", value: "y" },
  environment: {},
  metadata: { source: "import-sample-test" },
  tags: ["fixture"],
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
      plan: "starter",
      name: "Starter Org",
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
    const version = await db.collection("goldenDatasetVersions").findOne({
      datasetId: doc._id,
    });
    expect(version?.samples[0]).toMatchObject({
      id: "content_moderation-01",
      kind: "structured_output",
      expected: {
        type: "equals",
        value: expect.objectContaining({ flagged: false, category: "none", action: "allow" }),
      },
      metadata: { scenarioId: "CONTENT_MODERATION", catalog: "curated" },
      tags: expect.arrayContaining(["content_moderation", "safe"]),
    });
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

  it("starter tier: imports a catalog sample alongside canonical uploads", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    for (let i = 0; i < 5; i++) {
      await svc.createDataset(
        {
          scope: "team",
          teamId: teamId.toString(),
          name: `Upload-${i}`,
          format: "json",
        },
        [uploadedSample],
        ctx,
      );
    }
    await expect(
      svc.importSample(
        { sampleId: "TOPIC_CLASSIFICATION", teamId: teamId.toString() },
        ctx,
      ),
    ).resolves.toMatchObject({
      isSample: true,
      sampleId: "TOPIC_CLASSIFICATION",
    });
  });

  it("team tier: sample import allowed when under cap", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    for (let i = 0; i < 4; i++) {
      await svc.createDataset(
        {
          scope: "team",
          teamId: teamId.toString(),
          name: `Only-${i}`,
          format: "json",
        },
        [uploadedSample],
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
