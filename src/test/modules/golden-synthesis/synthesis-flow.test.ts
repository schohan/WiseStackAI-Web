/**
 * Integration: a synthesis job is queued, run by the worker, and its drafts are stored,
 * cancelled, or failed when its queued job is lost.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { runQueuedJobs } from "../../helpers/job-queue.js";
import { captureLogs } from "../../helpers/logs.js";
import { withRequestContext } from "../../../lib/request-context.js";

vi.mock("../../../lib/config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../lib/config")>();
  return { ...original, features: { ...original.features, goldenSynthesis: true } };
});
vi.mock("../../../lib/modules/platform-models/platform-models", () => ({
  resolvePlatformModel: async () => ({ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai" }),
}));

const { migration042JobQueue } = await import("../../../lib/db/migrations/042-job-queue.js");
const { GoldenSynthesisService } = await import("../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.js");
const { goldenSynthesisJobHandler } = await import("../../../lib/features/golden-synthesis/workflows/synthesis/synthesis-job.js");
const { GOLDEN_SYNTHESIS_JOBS_COLLECTION } = await import("../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.js");

let db: Db;
const orgId = new ObjectId();
const projectId = new ObjectId();
const ctx = { actorId: new ObjectId(), headers: new Headers() };
const contextsInput = {
  mode: "from_contexts" as const,
  name: "Refund goldens",
  projectId: projectId.toString(),
  contexts: [["Refunds take 14 days."], ["Returns need a receipt."]],
  options: { maxGoldensPerContext: 2 },
};

beforeAll(async () => {
  db = await setupTestDb();
  await migration042JobQueue.up(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  vi.unstubAllEnvs();
  await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "enterprise", settings: {} });
  await db.collection("projects").insertOne({
    _id: projectId,
    organizationId: orgId,
    teamId: null,
    name: "Support",
    requirements: { taskType: "general" },
    visibility: "org",
    createdBy: ctx.actorId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 100 });
});

const queued = () => db.collection<{ status: string }>("jobQueue").find().toArray();

describe("golden synthesis through the worker", () => {
  it("generates mock goldens from contexts, then commits them as a dataset", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(contextsInput, ctx);
    expect(job.model?.runner).toBe("mock");

    await runQueuedJobs(db);
    const ready = await service.getJob(job._id);
    expect(ready.status).toBe("ready_for_review");
    expect(ready.draftSamples).toHaveLength(4);
    expect(ready.creditsCharged).toBe(8);
    expect(ready.draftSamples[0]).toMatchObject({ kind: "text_generation", context: ["Refunds take 14 days."], sourceFile: "context-1" });

    const dataset = await service.commitJob(job._id, ready.draftSamples as never, ctx);
    expect(dataset.name).toBe("Refund goldens");
    expect((await service.getJob(job._id)).status).toBe("committed");
    const account = await db.collection("billingAccounts").findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBe(92);
  });

  it("logs the queue job in jobId and its own record in synthesisJobId", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    let id = "";
    const lines = (await captureLogs(async () => {
      await withRequestContext(async () => { id = (await service.createJob(contextsInput, ctx))._id.toString(); }, "generate");
      await runQueuedJobs(db);
    })).filter((line) => line.requestId === "generate");
    const [job] = await db.collection("jobQueue").find().toArray();
    const values = (key: string) => [...new Set(lines.map((line) => line[key]).filter(Boolean))];
    expect(lines.map((line) => line.msg)).toEqual(expect.arrayContaining(["synthesis job queued", "synthesis ready for review"]));
    expect(values("jobId")).toEqual([job!._id.toString()]);
    expect(values("synthesisJobId")).toEqual([id]);
    expect(lines.find((line) => line.msg === "job queued")).toMatchObject({ synthesisJobId: id, mode: "from_contexts" });
  });

  it("cancels a queued job so the worker never runs it", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(contextsInput, ctx);
    await service.cancelJob(job._id, ctx);
    await runQueuedJobs(db);

    expect((await service.getJob(job._id)).status).toBe("cancelled");
    expect((await queued()).map((row) => row.status)).toEqual(["cancelled"]);
  });

  it("fails a running job whose queued job is gone, once it has gone quiet", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob(contextsInput, ctx);
    await db.collection("jobQueue").deleteMany({});

    expect((await service.getJob(job._id)).status).toBe("queued");
    await db.collection(GOLDEN_SYNTHESIS_JOBS_COLLECTION).updateOne({ _id: job._id }, { $set: { updatedAt: new Date(Date.now() - 60_000) } });
    const lost = await service.getJob(job._id);
    expect(lost.status).toBe("failed");
    expect(lost.errorMessage).toMatch(/stopped before it finished/);
  });

  it("calls the synthesis model in live mode and stores its goldens", async () => {
    vi.stubEnv("INFERENCE_MODE", "live");
    vi.stubEnv("OPENROUTER_API_KEY", "sk-test");
    const service = new GoldenSynthesisService(db, orgId);
    const job = await service.createJob({ ...contextsInput, contexts: [["Refunds take 14 days."]] }, ctx);
    expect(job.model?.runner).toBe("live");
    const [queuedJob] = await db.collection("jobQueue").find().toArray();

    const sent: Array<Record<string, unknown>> = [];
    const fetchFn = async (_url: string, init: RequestInit) => {
      sent.push(JSON.parse(init.body as string));
      const rows = [{ input: "How long do refunds take?", expected_output: "14 days." }];
      return new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(rows) } }] }), { status: 200 });
    };
    await goldenSynthesisJobHandler(db, fetchFn).run({
      job: queuedJob as never,
      payload: queuedJob!.payload,
      signal: new AbortController().signal,
    });

    expect(sent[0]).toMatchObject({ model: "openai/gpt-x" });
    const ready = await service.getJob(job._id);
    expect(ready.status).toBe("ready_for_review");
    expect(ready.draftSamples).toMatchObject([
      { input: "How long do refunds take?", expected: { type: "equals", value: "14 days." }, metadata: { synthesis: { runner: "live" } } },
    ]);
  });

  it("records a failed run with its reason, and ignores a result after a cancel", async () => {
    const service = new GoldenSynthesisService(db, orgId);
    const handler = goldenSynthesisJobHandler(db);
    const job = await service.createJob(contextsInput, ctx);
    const [queuedJob] = await db.collection("jobQueue").find().toArray();
    await handler.onEnd!(queuedJob as never, "failed", "No text could be read from blank.txt");
    expect(await service.getJob(job._id)).toMatchObject({ status: "failed", errorMessage: "No text could be read from blank.txt" });

    const second = await service.createJob(contextsInput, ctx);
    await service.cancelJob(second._id, ctx);
    await service.recordResult(second._id, { draftSamples: [{ input: "late", expectedOutput: "x" }] });
    expect(await service.getJob(second._id)).toMatchObject({ status: "cancelled", draftSamples: [] });
  });
});
