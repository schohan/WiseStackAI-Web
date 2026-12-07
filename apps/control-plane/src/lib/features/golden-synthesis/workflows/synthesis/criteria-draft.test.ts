import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";

const submitJob = vi.fn(async (_payload: Record<string, unknown>) => ({ scenario: "mock" }));
const getStatus = vi.fn(async () => ({ status: "ready_for_review", progress: 1 }));
const getResults = vi.fn(async () => ({
  job_id: "x",
  status: "ready_for_review",
  draft_samples: [],
  draft_criteria: ["- Compares three vendors", "Cites a source for every price", "cites a source for every price"],
}));
vi.mock("../../../../config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../../config")>();
  return { ...original, features: { ...original.features, goldenSynthesis: true } };
});
vi.mock("../../../../modules/synthesis-backend-client/synthesis-backend.client", async (importOriginal) => {
  const original = await importOriginal<Record<string, unknown>>();
  return { ...original, SynthesisBackendClient: class { submitJob = submitJob; getStatus = getStatus; getResults = getResults; } };
});
vi.mock("../../../../modules/platform-models/platform-models", () => ({
  resolvePlatformModel: async () => ({ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai" }),
}));

const { GoldenSynthesisService } = await import("./golden-synthesis.service");
const { GoldenSynthesisJobRepository } = await import("./golden-synthesis-job.repository");
const { GoldenDatasetService } = await import("../../../golden-datasets/workflows/datasets/golden-dataset.service");
const { BenchmarkService } = await import("../../../benchmarks/workflows/runs/benchmark.service");

describe("criteria drafts and criteria runs", () => {
  let server: MongoMemoryServer;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const projectId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };
  const draftInput = {
    mode: "draft_criteria" as const,
    name: "",
    projectId: projectId.toString(),
    taskType: "research" as const,
    criteriaDescription: "A useful vendor report compares three vendors and cites a source for every price.",
  };

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db("criteria-draft");
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    submitJob.mockClear();
    await db.dropDatabase();
    await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "enterprise", settings: {} });
    await db.collection("projects").insertOne({
      _id: projectId,
      organizationId: orgId,
      teamId: null,
      name: "Vendor research",
      requirements: { taskType: "general" },
      visibility: "org",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it("sends the description and task to the execution plane, costs nothing, and stays out of the generation list", async () => {
    const job = await new GoldenSynthesisService(db, orgId).createJob(draftInput, ctx);

    expect(job.creditsEstimated).toBe(0);
    const payload = submitJob.mock.calls[0]![0] as { mode: string; options: Record<string, unknown> };
    expect(payload.mode).toBe("draft_criteria");
    expect(payload.options).toMatchObject({
      criteria_description: draftInput.criteriaDescription,
      task_label: "Research or long report",
    });
    expect(await new GoldenSynthesisJobRepository(db, orgId).listDrafts(projectId, ctx.actorId)).toEqual([]);
  });

  it("refuses a description too short to draft from", async () => {
    await expect(
      new GoldenSynthesisService(db, orgId).createJob({ ...draftInput, criteriaDescription: "good" }, ctx),
    ).rejects.toThrow(/Describe what a good answer does/);
    expect(submitJob).not.toHaveBeenCalled();
  });

  it("stores the drafted criteria cleaned, charges nothing, and can't be committed", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(draftInput, ctx);

    const synced = await service.syncJob(job._id);
    expect(synced.status).toBe("ready_for_review");
    expect(synced.draftCriteria).toEqual(["Compares three vendors", "Cites a source for every price"]);
    expect(synced.creditsCharged).toBe(0);
    await expect(service.commitJob(job._id, [], ctx)).rejects.toThrow(/not committed/);
  });

  it("stops a criteria run before credits when cases have nothing to be judged against", async () => {
    const dataset = await new GoldenDatasetService(db, orgId).createDataset(
      { projectId: projectId.toString(), name: "Vendor questions", format: "json", taskType: "research" },
      [{ id: "c1", kind: "text_generation", input: "Compare CRM vendors", expected: { type: "contains", value: "" }, environment: {}, metadata: {}, tags: [] }],
      ctx,
    );
    const benchmarkId = new ObjectId();
    await db.collection("benchmarks").insertOne({
      _id: benchmarkId,
      organizationId: orgId,
      teamId: new ObjectId(),
      name: "Vendor run",
      status: "queued",
      datasetId: dataset._id,
      datasetVersion: 1,
      modelIds: [new ObjectId()],
      config: { metrics: ["rubric_score"], runsPerSample: 1 },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await expect(new BenchmarkService(db, orgId).runBenchmark(benchmarkId, ctx)).rejects.toThrow(
      /no criteria for a good answer/,
    );
    expect(await db.collection("creditTransactions").countDocuments({})).toBe(0);

    // With dataset criteria the run gets past the criteria check.
    await new GoldenDatasetService(db, orgId).updateDataset(dataset._id, { criteria: ["Names a winner"] }, ctx);
    await expect(new BenchmarkService(db, orgId).runBenchmark(benchmarkId, ctx)).rejects.not.toThrow(/criteria/);
  });
});
