import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";

const submitJob = vi.fn(async (_payload: Record<string, unknown>) => ({ scenario: "mock" }));
const getStatus = vi.fn(async () => ({ status: "ready_for_review", progress: 1 }));
const getResults = vi.fn(async () => ({
  job_id: "x",
  status: "ready_for_review",
  draft_samples: [
    { input: "What is the capital of Peru?", expected_output: "Lima" },
    { input: "What is the capital of Chile?", expected_output: "Santiago" },
  ],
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

describe("case drafts", () => {
  let server: MongoMemoryServer;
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
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db("case-draft");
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
      name: "Geography",
      requirements: { taskType: "general" },
      visibility: "org",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 100 });
  });

  it("sends the prompt, context, task and a capped count, estimates 2 credits a case, and stays out of the generation list", async () => {
    const job = await new GoldenSynthesisService(db, orgId).createJob(draftInput, ctx);

    expect(job.creditsEstimated).toBe(10);
    const payload = submitJob.mock.calls[0]![0] as { mode: string; options: Record<string, unknown> };
    expect(payload.mode).toBe("draft_cases");
    expect(payload.options).toMatchObject({
      case_prompt: draftInput.casePrompt,
      case_context: draftInput.caseContext,
      case_count: 5,
      task_label: "Answer questions",
    });
    expect(await new GoldenSynthesisJobRepository(db, orgId).listDrafts(projectId, ctx.actorId)).toEqual([]);
  });

  it("explains a missing synthesis model in words, not the execution plane's code", async () => {
    getStatus.mockResolvedValueOnce({ status: "failed", progress: 1, error_message: "model_required" } as never);
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(draftInput, ctx);
    const synced = await service.syncJob(job._id);
    expect(synced.status).toBe("failed");
    expect(synced.errorMessage).toMatch(/No model is available/);
  });

  it("refuses a draft with no prompt", async () => {
    await expect(
      new GoldenSynthesisService(db, orgId).createJob({ ...draftInput, casePrompt: "  " }, ctx),
    ).rejects.toThrow(/prompt is needed/);
    expect(submitJob).not.toHaveBeenCalled();
  });

  it("refuses a draft the balance can't pay for, before calling the model", async () => {
    await db.collection("billingAccounts").updateOne({ organizationId: orgId }, { $set: { creditBalance: 4 } });
    await expect(new GoldenSynthesisService(db, orgId).createJob(draftInput, ctx)).rejects.toThrow(/has 4/);
    expect(submitJob).not.toHaveBeenCalled();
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

    const synced = await service.syncJob(job._id);
    expect(synced.status).toBe("ready_for_review");
    expect(synced.creditsCharged).toBe(4);
    await service.syncJob(job._id);
    const account = await db.collection("billingAccounts").findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBe(96);
    expect(await db.collection("creditUsageRecords").countDocuments({ organizationId: orgId, reason: "golden_synthesis" })).toBe(1);
    expect(synced.draftSamples).toMatchObject([
      { kind: "text_generation", input: "What is the capital of Peru?", expected: { type: "equals", value: "Lima" } },
      { kind: "text_generation", input: "What is the capital of Chile?", expected: { type: "equals", value: "Santiago" } },
    ]);
    await expect(service.commitJob(job._id, [], ctx)).rejects.toThrow(/not committed/);
  });
});
