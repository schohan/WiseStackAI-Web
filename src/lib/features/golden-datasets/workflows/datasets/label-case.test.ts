import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";
import { GoldenDatasetService } from "./golden-dataset.service";
import {
  DatasetCaseConflictError,
  DatasetNameConflictError,
  DatasetVersionConflictError,
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  type GoldenDatasetSample,
} from "./golden-dataset.schema";

const file = { fileId: "6b0c7f93b3baa4de8e21d4fa", name: "r1.png", mimeType: "image/png" };

function sample(id: string, reviewed?: boolean): GoldenDatasetSample {
  return {
    id,
    kind: "structured_output",
    input: "Extract the total.",
    expected: { type: "equals", value: { total: "$9.99" } },
    environment: {},
    metadata: {},
    tags: [],
    files: [file],
    ...(reviewed === false ? { reviewed: false } : {}),
  };
}

describe("labelling a case", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const datasetId = new ObjectId();
  const versionId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("label-case"));
    const now = new Date();
    await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
      _id: datasetId,
      organizationId: orgId,
      teamId: null,
      scope: "org",
      name: "Receipts",
      currentVersion: 1,
      versions: [{ version: 1, versionId, sampleCount: 2, storageSizeMb: 0, status: "ready", createdBy: ctx.actorId, createdAt: now }],
      format: "json",
      status: "active",
      taskType: "field_extraction",
      fieldSchema: [{ name: "total", type: "money" }],
      createdBy: ctx.actorId,
      createdAt: now,
      updatedAt: now,
    });
    await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
      _id: versionId,
      datasetId,
      organizationId: orgId,
      version: 1,
      samples: [sample("a", false), sample("b", false)],
      metadata: { sampleCount: 2, avgInputLength: 0, avgOutputLength: 0 },
      storageSizeMb: 0,
      status: "ready",
      createdBy: ctx.actorId,
      createdAt: now,
    });
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  it("saves the corrected values in place, marks the case reviewed and logs it", async () => {
    const service = new GoldenDatasetService(db, orgId);
    const before = await service.getVersionSamples(datasetId, 1, 0, 10);
    expect(before.metadata.unreviewedCases).toBe(2);
    expect(before.metadata.warnings?.some((warning) => warning.includes("2 cases still have"))).toBe(true);

    const { sample: saved, version } = await service.labelCase(datasetId, "a", { total: "$10.99" }, ctx, 1);
    expect(version).toBe(1);
    expect(saved).toMatchObject({ id: "a", expected: { type: "equals", value: { total: "$10.99" } }, files: [file] });
    expect("reviewed" in saved).toBe(false);

    const after = await service.getVersionSamples(datasetId, 1, 0, 10);
    expect(after.metadata.unreviewedCases).toBe(1);
    expect(after.samples.map((item) => item.reviewed)).toEqual([undefined, false]);
    const dataset = await db.collection(GOLDEN_DATASETS_COLLECTION).findOne({ _id: datasetId });
    expect(dataset?.currentVersion).toBe(1);
    const audit = await db.collection("auditLogs").findOne({ resourceId: datasetId });
    expect(audit?.after).toMatchObject({ caseId: "a", reviewed: true });
  });

  it("marks a case reviewed without touching its answer, and refuses an answer that changed meanwhile", async () => {
    const service = new GoldenDatasetService(db, orgId);
    const stored = { type: "equals", value: { total: "$10.99" } };
    const kept = await service.labelCase(datasetId, "a", undefined, ctx, 1, stored);
    expect(kept.sample.expected).toEqual(stored);

    const stale = service.labelCase(datasetId, "a", { total: "$3.00" }, ctx, 1, { type: "equals", value: { total: "$9.99" } });
    await expect(stale).rejects.toBeInstanceOf(DatasetCaseConflictError);
    await expect(stale).rejects.toMatchObject({ sample: { id: "a", expected: stored } });
    const after = await service.getVersionSamples(datasetId, 1, 0, 10);
    expect(after.samples[0].expected).toEqual(stored);

    // Two saves that both read the case before either wrote it: one wins, the other is told.
    const both = await Promise.allSettled([
      service.labelCase(datasetId, "a", { total: "$1.00" }, ctx, 1, stored),
      service.labelCase(datasetId, "a", { total: "$2.00" }, ctx, 1, stored),
    ]);
    expect(both.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
    await service.labelCase(datasetId, "a", { total: "$10.99" }, ctx, 1);
  });

  it("renames a dataset, refusing a name already used in its sharing scope", async () => {
    await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
      _id: new ObjectId(),
      organizationId: orgId,
      teamId: null,
      scope: "org",
      name: "Taken",
      currentVersion: 0,
      versions: [],
      format: "json",
      status: "active",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new GoldenDatasetService(db, orgId);
    await expect(service.updateDataset(datasetId, { name: "Taken" }, ctx)).rejects.toBeInstanceOf(DatasetNameConflictError);
    const renamed = await service.updateDataset(datasetId, { name: "Receipts (checked)" }, ctx);
    expect(renamed.name).toBe("Receipts (checked)");
  });

  it("starts a new version when a run has used the current one, then edits that", async () => {
    const service = new GoldenDatasetService(db, orgId);
    await db.collection("benchmarks").insertOne({
      organizationId: orgId, kind: "run", name: "Nightly", datasetId, datasetVersion: 1, status: "completed",
    });
    const first = await service.labelCase(datasetId, "b", { total: "$1.00" }, ctx, 1);
    expect(first.version).toBe(2);
    const scored = await service.getVersionSamples(datasetId, 1, 0, 10);
    expect(scored.samples[1]).toMatchObject({ id: "b", expected: { value: { total: "$9.99" } }, reviewed: false });

    const second = await service.labelCase(datasetId, "b", { total: "$2.00" }, ctx, 2);
    expect(second.version).toBe(2);
    const current = await service.getVersionSamples(datasetId, 2, 0, 10);
    expect(current.samples[1]).toMatchObject({ expected: { value: { total: "$2.00" } } });
    expect(current.samples).toHaveLength(2);

    await expect(service.labelCase(datasetId, "b", {}, ctx, 1)).rejects.toBeInstanceOf(DatasetVersionConflictError);
  });

  it("refuses unknown cases and other organisations' datasets", async () => {
    await expect(new GoldenDatasetService(db, orgId).labelCase(datasetId, "zzz", {}, ctx)).rejects.toThrow(/not found/);
    await expect(new GoldenDatasetService(db, new ObjectId()).labelCase(datasetId, "b", {}, ctx)).rejects.toThrow(/not found/);
  });
});
