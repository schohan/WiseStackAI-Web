import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { GoldenDatasetService } from "./golden-dataset.service";
import { requireDatasetAccess } from "./dataset-access";
import { BenchmarkService } from "../../../benchmarks/workflows/runs/benchmark.service";
import { DatasetNotInProjectError } from "../../../../modules/projects/project.schema";
import type { GoldenDatasetSample } from "./golden-dataset.schema";

const SAMPLE: GoldenDatasetSample = {
  id: "c1",
  kind: "text_generation",
  input: { prompt: "Summarise the refund policy" },
  expected: { type: "equals", value: "ok" },
  environment: {},
  metadata: {},
  tags: [],
};

describe("datasets belong to one project", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const owner = new ObjectId();
  const colleague = new ObjectId();
  const ctx = { actorId: owner, headers: new Headers() };

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("dataset-project-scope"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "enterprise", settings: {} });
  });

  async function project(visibility: "org" | "private"): Promise<ObjectId> {
    const { insertedId } = await db.collection("projects").insertOne({
      organizationId: orgId,
      teamId: null,
      name: `Project ${new ObjectId()}`,
      requirements: { taskType: "general" },
      visibility,
      createdBy: owner,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    return insertedId;
  }

  const dataset = (projectId: ObjectId, name = "Tickets") =>
    new GoldenDatasetService(db, orgId).createDataset({ projectId: projectId.toString(), name, format: "json" }, [SAMPLE], ctx);

  it("lists only the project's own datasets and allows the same name in two projects", async () => {
    const support = await project("org");
    const billing = await project("org");
    await dataset(support);
    await dataset(billing);
    const service = new GoldenDatasetService(db, orgId);
    expect(await service.listDatasets(support)).toHaveLength(1);
    expect(await service.listDatasets(billing)).toHaveLength(1);
  });

  it("hides a private project's dataset from other members with a 404", async () => {
    const privateProject = await project("private");
    const doc = await dataset(privateProject);
    expect(await requireDatasetAccess(db, orgId, owner.toString(), doc._id.toString())).toBeNull();
    const denied = await requireDatasetAccess(db, orgId, colleague.toString(), doc._id.toString());
    expect(denied?.status).toBe(404);
  });

  it("refuses to point a benchmark at another project's dataset", async () => {
    const support = await project("org");
    const billing = await project("org");
    const foreign = await dataset(billing);
    const benchmarkId = new ObjectId();
    await db.collection("benchmarks").insertOne({
      _id: benchmarkId,
      organizationId: orgId,
      projectId: support,
      teamId: null,
      name: "Draft",
      status: "draft",
      modelIds: [],
      config: { metrics: [] },
      createdBy: owner,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await expect(
      new BenchmarkService(db, orgId).updateBenchmark(benchmarkId, { datasetId: foreign._id.toString() }, ctx),
    ).rejects.toBeInstanceOf(DatasetNotInProjectError);
  });
});
