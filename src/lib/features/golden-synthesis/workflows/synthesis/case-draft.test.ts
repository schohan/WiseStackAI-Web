import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";

vi.mock("../../../../config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../../config")>();
  return { ...original, features: { ...original.features, goldenSynthesis: true } };
});
vi.mock("../../../../modules/platform-models/platform-models", () => ({
  resolvePlatformModel: async () => ({ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai" }),
}));

const { GoldenSynthesisService } = await import("./golden-synthesis.service");
const { GoldenSynthesisJobRepository } = await import("./golden-synthesis-job.repository");
const { runQueuedJobs } = await import("../../../../../test/helpers/job-queue");

describe("case drafts", () => {
  const queuedJobs = () => db.collection<{ type: string; status: string; payload: { synthesisJobId: string } }>("jobQueue").find().toArray();
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const projectId = new ObjectId();
  const ctx = { actorId: new ObjectId(), headers: new Headers() };
  const draftInput = {
    mode: "draft_cases" as const,
    name: "",
    projectId: projectId.toString(),
    taskType: "question_answering" as const,
    casePrompt: "What is the capital of France?",
    caseContext: "Answer with the city name only.",
    caseCount: 9,
  };

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("case-draft"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "enterprise", settings: {} });
    await db.collection("projects").insertOne({
      _id: projectId,
      organizationId: orgId,
      teamId: null,
      name: "Geography",
      requirements: { taskType: "general" },
      visibility: "org",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 100 });
  });

  it("queues the prompt, context, task and a capped count, estimates 2 credits a case, and stays out of the generation list", async () => {
    const job = await new GoldenSynthesisService(db, orgId).createJob(draftInput, ctx);

    expect(job.creditsEstimated).toBe(10);
    expect(job).toMatchObject({
      mode: "draft_cases",
      casePrompt: draftInput.casePrompt,
      caseContext: draftInput.caseContext,
      caseCount: 5,
      taskLabel: "Answer questions",
    });
    const queued = await queuedJobs();
    expect(queued.map((row) => [row.type, row.payload.synthesisJobId])).toEqual([["golden_synthesis", job._id.toString()]]);
    expect(job.executionJobId).toBe(queued[0]!._id.toHexString());
    expect(await new GoldenSynthesisJobRepository(db, orgId).listDrafts(projectId, ctx.actorId)).toEqual([]);
  });

  it("keeps the cases already written, without blanks or the example itself", async () => {
    const job = await new GoldenSynthesisService(db, orgId).createJob(
      { ...draftInput, caseExisting: [" ", draftInput.casePrompt, "x".repeat(600)] }, ctx,
    );
    expect(job.caseExisting).toEqual(["x".repeat(500)]);
  });

  it("doesn't charge for a draft cancelled before it was ready", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(draftInput, ctx);
    await service.cancelJob(job._id, ctx);
    await service.recordResult(job._id, { draftSamples: [{ input: "What is the capital of Peru?", expectedOutput: "Lima" }] });
    expect((await service.getJob(job._id)).status).toBe("cancelled");
    expect((await db.collection("billingAccounts").findOne({ organizationId: orgId }))?.creditBalance).toBe(100);
  });

  it("explains a missing synthesis model in words, not the runner's code", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(draftInput, ctx);
    await service.recordFailure(job._id, "model_required");
    const synced = await service.getJob(job._id);
    expect(synced.status).toBe("failed");
    expect(synced.errorMessage).toMatch(/No model is available/);
  });

  it("refuses a draft with no prompt", async () => {
    await expect(
      new GoldenSynthesisService(db, orgId).createJob({ ...draftInput, casePrompt: "  " }, ctx),
    ).rejects.toThrow(/prompt is needed/);
    expect(await queuedJobs()).toHaveLength(0);
  });

  it("refuses a draft the balance can't pay for, before calling the model", async () => {
    await db.collection("billingAccounts").updateOne({ organizationId: orgId }, { $set: { creditBalance: 4 } });
    await expect(new GoldenSynthesisService(db, orgId).createJob(draftInput, ctx)).rejects.toThrow(/has 4/);
    expect(await queuedJobs()).toHaveLength(0);
  });

  it("refuses a draft over the org's per-generation limit", async () => {
    await db.collection("systemConfig").insertOne({
      key: "aiDefaults.maxCreditsPerGeneration", value: 6, valueType: "number", scope: "org", scopeId: orgId.toString(),
    });
    await expect(new GoldenSynthesisService(db, orgId).createJob(draftInput, ctx)).rejects.toThrow(/allows for one generation/);
  });

  it("stores the drafted cases as typed samples, charges 2 credits a case once, and can't be committed", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(draftInput, ctx);

    const drafts = {
      draftSamples: [
        { input: "What is the capital of Peru?", expectedOutput: "Lima" },
        { input: "What is the capital of Chile?", expectedOutput: "Santiago" },
      ],
    };
    const synced = (await service.recordResult(job._id, drafts))!;
    expect(synced.status).toBe("ready_for_review");
    expect(synced.creditsCharged).toBe(4);
    await service.recordResult(job._id, drafts);
    const account = await db.collection("billingAccounts").findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBe(96);
    expect(await db.collection("creditUsageRecords").countDocuments({ organizationId: orgId, reason: "golden_synthesis" })).toBe(1);
    expect(synced.draftSamples).toMatchObject([
      { kind: "text_generation", input: "What is the capital of Peru?", expected: { type: "equals", value: "Lima" } },
      { kind: "text_generation", input: "What is the capital of Chile?", expected: { type: "equals", value: "Santiago" } },
    ]);
    await expect(service.commitJob(job._id, [], ctx)).rejects.toThrow(/not committed/);
  });

  it("runs a mock draft through the worker", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(draftInput, ctx);
    await runQueuedJobs(db);
    const done = await service.getJob(job._id);
    expect(done.status).toBe("ready_for_review");
    expect(done.draftSamples.map((sample) => sample.input)).toEqual(
      [1, 2, 3, 4, 5].map((i) => `Variation ${i} of: ${draftInput.casePrompt.split("\n")[0]!.slice(0, 120)}`),
    );
    expect((await queuedJobs()).map((row) => row.status)).toEqual(["completed"]);
  });
});
