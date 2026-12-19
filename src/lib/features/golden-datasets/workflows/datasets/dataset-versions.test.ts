import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";
import { migration048DatasetVersionNumbers } from "../../../../db/migrations/048-dataset-version-numbers";
import { GoldenDatasetService } from "./golden-dataset.service";
import {
  DatasetInUseError,
  DatasetVersionConflictError,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
  type GoldenDatasetSample,
} from "./golden-dataset.schema";

function sample(id: string, prompt = `Question ${id}`, tags: string[] = []): GoldenDatasetSample {
  return {
    id,
    kind: "text_generation",
    input: { prompt },
    expected: { type: "equals", value: `Answer ${id}` },
    environment: {},
    metadata: {},
    tags,
  };
}

describe("dataset versions and use", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  let service: GoldenDatasetService;
  let datasetId: ObjectId;
  const orgId = new ObjectId();
  const projectId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("dataset-versions"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    await db.collection("projects").insertOne({ _id: projectId, organizationId: orgId, name: "Support", teamId: null });
    service = new GoldenDatasetService(db, orgId);
    datasetId = (
      await service.createDataset(
        { projectId: projectId.toString(), name: "Tickets", format: "json" },
        [sample("a", "Reset my password", ["login"]), sample("b", "Cancel my plan")],
        ctx,
      )
    )._id;
  });

  const versionDocs = () => db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).find({ datasetId }).toArray();

  // With the index the second save is stopped at the insert; without it, at the dataset.
  for (const indexed of [true, false]) {
    it(`lets one of two uploads at once have the number (${indexed ? "with" : "without"} the index)`, async () => {
      if (indexed) await migration048DatasetVersionNumbers.up(db);
      const saves = await Promise.allSettled([
        service.createVersion(datasetId, [sample("x")], "json", ctx, { baseVersion: 1 }),
        service.createVersion(datasetId, [sample("y")], "json", ctx, { baseVersion: 1 }),
      ]);
      const failed = saves.filter((save) => save.status === "rejected");
      expect(failed).toHaveLength(1);
      expect(failed[0].reason).toBeInstanceOf(DatasetVersionConflictError);
      const dataset = await service.getDataset(datasetId);
      expect(dataset?.versions.map((version) => version.version)).toEqual([1, 2]);
      expect(await versionDocs()).toHaveLength(2);
    });

    it(`keeps every case added at the same moment (${indexed ? "with" : "without"} the index)`, async () => {
      if (indexed) await migration048DatasetVersionNumbers.up(db);
      await Promise.all([
        service.appendSamples(datasetId, [sample("x")], ctx),
        service.appendSamples(datasetId, [sample("y")], ctx),
      ]);
      const { samples } = await service.getVersionSamples(datasetId, 3, 0, 10);
      expect(samples.map((item) => item.id).sort()).toEqual(["a", "b", "x", "y"]);
    });
  }

  it("refuses a file meant for an older version", async () => {
    await service.createVersion(datasetId, [sample("x")], "json", ctx);
    await expect(
      service.createVersion(datasetId, [sample("y")], "json", ctx, { baseVersion: 1 }),
    ).rejects.toThrow(/now at v2/);
  });

  it("takes the number back from a save that stopped half way", async () => {
    await migration048DatasetVersionNumbers.up(db);
    const leftover = { datasetId, organizationId: orgId, version: 2, samples: [], metadata: {} };
    const { insertedId } = await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({ ...leftover, createdAt: new Date() });
    await expect(service.createVersion(datasetId, [sample("x")], "json", ctx)).rejects.toBeInstanceOf(DatasetVersionConflictError);
    await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).updateOne({ _id: insertedId }, { $set: { createdAt: new Date(0) } });
    expect((await service.createVersion(datasetId, [sample("x")], "json", ctx)).currentVersion).toBe(2);
  });

  it("stops the migration and names a number stored twice, changing nothing", async () => {
    await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({ datasetId, organizationId: orgId, version: 1 });
    await expect(migration048DatasetVersionNumbers.up(db)).rejects.toThrow(`${datasetId} v1`);
    expect(await versionDocs()).toHaveLength(2);
  });

  it("names the benchmarks that stop a delete, including ones that only used it before", async () => {
    const current = new ObjectId();
    const moved = new ObjectId();
    await db.collection("benchmarks").insertMany([
      { _id: current, organizationId: orgId, kind: "definition", name: "Support bot", datasetId, datasetVersion: 1, status: "active", createdAt: new Date(3) },
      { organizationId: orgId, kind: "run", definitionId: current, name: "Support bot", datasetId, datasetVersion: 1, status: "completed", createdAt: new Date(2) },
      { _id: moved, organizationId: orgId, kind: "definition", name: "Routing", datasetId: new ObjectId(), datasetVersion: 1, status: "archived", createdAt: new Date(1) },
      { organizationId: orgId, kind: "run", definitionId: moved, name: "Routing", datasetId, datasetVersion: 1, status: "completed", createdAt: new Date(0) },
    ]);
    expect(await service.usage(datasetId)).toEqual([
      { id: current.toString(), name: "Support bot", version: 1, archived: false, pastOnly: false },
      { id: moved.toString(), name: "Routing", version: 1, archived: true, pastOnly: true },
    ]);
    expect((await service.useCounts([datasetId])).get(datasetId.toString())).toBe(1);

    const refused = await service.deleteDataset(datasetId, ctx).catch((err) => err);
    expect(refused).toBeInstanceOf(DatasetInUseError);
    expect(refused.message).toContain('"Support bot", "Routing"');
    expect(await service.getDataset(datasetId)).not.toBeNull();

    await db.collection("benchmarks").deleteMany({});
    await service.deleteDataset(datasetId, ctx);
    expect(await service.getDataset(datasetId)).toBeNull();
    expect(await versionDocs()).toHaveLength(0);
  });

  it("searches the whole version and keeps each case's number", async () => {
    const all = await service.getVersionSamples(datasetId, 1, 1, 10);
    expect(all).toMatchObject({ total: 2, numbers: [2] });
    expect(await service.getVersionSamples(datasetId, 1, 0, 10, " PLAN ")).toMatchObject({ total: 1, numbers: [2] });
    expect((await service.getVersionSamples(datasetId, 1, 0, 10, "login")).numbers).toEqual([1]);
    expect((await service.getVersionSamples(datasetId, 1, 0, 10, "answer b")).numbers).toEqual([2]);
    // Field names are not text a person searches for.
    expect((await service.getVersionSamples(datasetId, 1, 0, 10, "prompt")).total).toBe(0);
  });
});
