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
let projectFree: string;
let projectTeam: string;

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
  projectFree = await insertProject(orgIdFree);
  projectTeam = await insertProject(orgIdTeam);
});

async function insertProject(organizationId: ObjectId): Promise<string> {
  const { insertedId } = await db.collection("projects").insertOne({
    organizationId,
    teamId,
    name: "Support bot",
    requirements: { taskType: "general" },
    visibility: "team",
    createdBy: ctx.actorId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return insertedId.toString();
}

describe("GoldenDatasetService.importSample", () => {
  it("free tier: first sample import succeeds with carve-out", async () => {
    const svc = new GoldenDatasetService(db, orgIdFree);
    const doc = await svc.importSample(
      { sampleId: "CONTENT_MODERATION", projectId: projectFree, teamId: teamId.toString() },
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

  it("free tier: datasets are unlimited unless the billing account sets a cap", async () => {
    const svc = new GoldenDatasetService(db, orgIdFree);
    await svc.importSample(
      { sampleId: "CONTENT_MODERATION", projectId: projectFree, teamId: teamId.toString() },
      ctx,
    );
    await svc.importSample(
      { sampleId: "PII_DETECTION", projectId: projectFree, teamId: teamId.toString() },
      ctx,
    );
    await db.collection("billingAccounts").updateOne(
      { organizationId: orgIdFree },
      { $set: { organizationId: orgIdFree, "limits.maxGoldenDatasets": 2 } },
      { upsert: true },
    );
    await expect(
      svc.importSample(
        { sampleId: "BIAS_DETECTION", projectId: projectFree, teamId: teamId.toString() },
        ctx,
      ),
    ).rejects.toThrow(DatasetLimitError);
  });

  it("rejects duplicate sampleId in the same project", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    await svc.importSample(
      { sampleId: "DOC_QA", projectId: projectTeam, teamId: teamId.toString() },
      ctx,
    );
    await expect(
      svc.importSample(
        { sampleId: "DOC_QA", projectId: projectTeam, teamId: teamId.toString() },
        ctx,
      ),
    ).rejects.toThrow(SampleAlreadyImportedError);
  });

  it("starter tier: imports a catalog sample alongside canonical uploads", async () => {
    const svc = new GoldenDatasetService(db, orgIdTeam);
    for (let i = 0; i < 5; i++) {
      await svc.createDataset(
        {
          projectId: projectTeam,
          name: `Upload-${i}`,
          format: "json",
        },
        [uploadedSample],
        ctx,
      );
    }
    await expect(
      svc.importSample(
        { sampleId: "TOPIC_CLASSIFICATION", projectId: projectTeam, teamId: teamId.toString() },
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
          projectId: projectTeam,
          name: `Only-${i}`,
          format: "json",
        },
        [uploadedSample],
        ctx,
      );
    }
    const doc = await svc.importSample(
      { sampleId: "ENTITY_EXTRACTION", projectId: projectTeam, teamId: teamId.toString() },
      ctx,
    );
    expect(doc.isSample).toBe(true);
    expect(doc.sampleId).toBe("ENTITY_EXTRACTION");
  });
});
