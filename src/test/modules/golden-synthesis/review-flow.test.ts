/**
 * Integration: a person checks generated questions, their changes are kept on the job, and saving
 * stores and charges for exactly what they kept.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { APIContext } from "astro";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { runQueuedJobs } from "../../helpers/job-queue.js";

let db: Db;
const orgId = new ObjectId();
const projectId = new ObjectId();
const userId = new ObjectId();
const ctx = { actorId: userId, headers: new Headers() };

vi.mock("../../../lib/config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../lib/config")>();
  return { ...original, features: { ...original.features, goldenSynthesis: true } };
});
vi.mock("../../../lib/modules/platform-models/platform-models", () => ({
  resolvePlatformModel: async () => ({ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai" }),
}));
vi.mock("../../../lib/db-config", () => ({ getMongoDb: () => db }));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requireAuth: async () => ({ user: { id: userId.toString() } }),
  resolveTenantContext: async () => orgId,
  requirePermission: async () => undefined,
}));
vi.mock("../../../lib/features/golden-datasets/workflows/datasets/dataset-access", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  requireSynthesisJobAccess: async () => undefined,
}));

const { migration042JobQueue } = await import("../../../lib/db/migrations/042-job-queue.js");
const { GoldenSynthesisService } = await import("../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.js");
const { GoldenDatasetService } = await import("../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service.js");
const { GoldenDatasetRepository } = await import("../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.repository.js");
const { GET, PATCH, DELETE } = await import("../../../pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/index");
const { POST: commit } = await import("../../../pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/commit");
const { POST: retry } = await import("../../../pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/retry");

let jobId: string;
const call = async (route: (context: APIContext) => Promise<Response>, body?: unknown, id = jobId) => {
  const request = new Request("http://localhost/api", body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  const res = await route({ params: { orgId: orgId.toString(), jobId: id }, request } as unknown as APIContext);
  return { status: res.status, data: (await res.json()) as Record<string, any> };
};
const balance = async () => (await db.collection("billingAccounts").findOne({ organizationId: orgId }))?.creditBalance;
const sampleRow = { id: "x", kind: "text_generation", input: "Q", expected: { type: "equals", value: "A" }, environment: {}, metadata: {}, tags: [] };
const addDataset = (name: string) =>
  new GoldenDatasetService(db, orgId).createDataset({ projectId: projectId.toString(), name, format: "json" }, [sampleRow] as never, ctx);

beforeAll(async () => {
  db = await setupTestDb();
  await migration042JobQueue.up(db);
});
afterAll(async () => {
  await teardownTestDb();
});
beforeEach(async () => {
  vi.restoreAllMocks();
  await clearTestDb();
  await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "enterprise", settings: {} });
  await db.collection("projects").insertOne({
    _id: projectId, organizationId: orgId, teamId: null, name: "Leave", visibility: "org", createdBy: userId,
    requirements: { taskType: "general" }, createdAt: new Date(), updatedAt: new Date(),
  });
  await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 100 });
  const documentId = new ObjectId();
  await db.collection("datasetSourceDocuments").insertOne({
    _id: documentId, organizationId: orgId, teamId: null, createdBy: userId, originalName: "leave.txt", mimeType: "text/plain", sizeBytes: 3,
    storageProvider: "local", storageKey: "leave.txt", status: "uploaded", createdAt: new Date(), updatedAt: new Date(),
  });
  const job = await new GoldenSynthesisService(db, orgId).createJob(
    { mode: "from_documents", name: "Leave policy", projectId: projectId.toString(), documentIds: [documentId.toString()], options: { maxGoldensPerContext: 4, unanswerableShare: 0.25, multiHopShare: 0 } },
    ctx,
  );
  jobId = job._id.toString();
  await runQueuedJobs(db);
});

describe("checking generated questions", () => {
  it("keeps the changes, then saves and charges for what was kept", async () => {
    const ready = (await call(GET)).data;
    expect(ready).toMatchObject({ status: "ready_for_review", review: { revision: 0, removedIds: [], nameTaken: false, documentCount: 1, requestedCount: 4 } });
    const unanswerable = ready.draftSamples.find((row: any) => row.answerable === false);
    const [first, second, third] = ready.draftSamples.filter((row: any) => row.answerable);

    const kept = await call(PATCH, {
      revision: 0, name: "Leave 2026", description: "HR",
      edits: [
        { id: first.id, answer: " Corrected answer. " },
        { id: second.id, removed: true },
        { id: third.id, answer: "" },
        { id: unanswerable.id, answerable: true, answer: "Five days." },
      ],
    });
    expect(kept.data).toEqual({ revision: 1, nameTaken: false });
    const again = (await call(GET)).data;
    expect(again).toMatchObject({ datasetName: "Leave 2026", review: { revision: 1, removedIds: [second.id], description: "HR" } });
    expect(again.draftSamples).toHaveLength(4);

    const saved = await call(commit, { revision: 1 });
    expect(saved.status).toBe(201);
    const service = new GoldenDatasetService(db, orgId);
    const dataset = await service.getDataset(new ObjectId(saved.data.datasetId));
    expect(dataset).toMatchObject({ name: "Leave 2026", description: "HR", taskType: "document_qa" });
    const { samples } = await service.getVersionSamples(dataset!._id, 1, 0, 100);
    const row = (id: string) => samples.find((item) => item.id === id);
    expect(samples).toHaveLength(3);
    // Judges compare with `reference`, so it always follows the corrected answer.
    expect(row(first.id)).toMatchObject({ expected: { type: "equals", value: "Corrected answer." }, reference: "Corrected answer." });
    expect(row(third.id)).toMatchObject({ expected: { type: "contains", value: [] } });
    expect(row(third.id)).not.toHaveProperty("reference");
    expect(row(unanswerable.id)).toMatchObject({ answerable: true, questionType: "lookup", reference: "Five days." });
    // 3 questions at 2 credits, 1 document at 1.
    expect(await balance()).toBe(93);
    expect((await call(GET)).data).toMatchObject({ status: "committed", creditsCharged: 7, review: null });
  });

  it("refuses a change or a save from a page that missed another change", async () => {
    await call(PATCH, { revision: 0, edits: [], name: "First" });
    expect(await call(PATCH, { revision: 0, edits: [], name: "Second" })).toMatchObject({ status: 409, data: { code: "REVIEW_CONFLICT" } });
    expect(await call(commit, { revision: 0 })).toMatchObject({ status: 409, data: { code: "REVIEW_CONFLICT" } });
    expect((await call(GET)).data).toMatchObject({ status: "ready_for_review", datasetName: "First" });
    expect(await balance()).toBe(100);
  });

  it("lets a taken name be changed, and charges only for the save that works", async () => {
    await addDataset("Leave policy");
    expect((await call(GET)).data.review.nameTaken).toBe(true);
    expect(await call(commit, { revision: 0 })).toMatchObject({ status: 409, data: { code: "DATASET_NAME_CONFLICT" } });
    expect(await balance()).toBe(100);
    expect((await call(PATCH, { revision: 0, edits: [], name: "Leave policy 2" })).data.nameTaken).toBe(false);
    expect((await call(commit, { revision: 1 })).status).toBe(201);
    expect(await balance()).toBe(91);
  });

  it("refuses a name that is taken before anything is generated", async () => {
    await addDataset("Taken");
    await expect(new GoldenSynthesisService(db, orgId).createJob(
      { mode: "from_contexts", name: "Taken ", projectId: projectId.toString(), contexts: [["Text."]], options: {} }, ctx,
    )).rejects.toThrow(/already called "Taken"/);
  });

  it("says which questions stop a save", async () => {
    const { draftSamples } = (await call(GET)).data;
    await call(PATCH, { revision: 0, edits: [{ id: draftSamples[0].id, question: "  " }] });
    expect(await call(commit, { revision: 1 })).toMatchObject({ status: 400, data: { error: "1 question is blank. Write it or remove it." } });
    await call(PATCH, { revision: 1, edits: draftSamples.map((row: any) => ({ id: row.id, removed: true })) });
    expect((await call(commit, { revision: 2 })).data.error).toBe("Keep at least one question to save.");
    expect((await call(PATCH, { revision: 2, edits: [{ id: "a", answer: 4 }] })).status).toBe(400);
  });

  it("leaves no empty dataset behind when the records can't be stored, so the name stays free", async () => {
    const store = vi.spyOn(GoldenDatasetRepository.prototype, "createVersion").mockRejectedValue(new Error("disk full"));
    expect((await call(commit, { revision: 0 })).status).toBe(500);
    expect(await db.collection("goldenDatasets").countDocuments()).toBe(0);
    expect(await balance()).toBe(100);
    store.mockRestore();
    expect((await call(commit, { revision: 0 })).status).toBe(201);
    expect(await balance()).toBe(91);
  });

  it("starts a failed generation again in place of the old one, and refuses one that worked", async () => {
    expect((await call(retry, {})).status).toBe(400);
    await db.collection("goldenSynthesisJobs").updateOne({ _id: new ObjectId(jobId) }, { $set: { status: "failed" } });
    const started = await call(retry, {});
    expect(started.status).toBe(201);
    expect((await call(GET)).data.status).toBe("cancelled");
    await runQueuedJobs(db);
    expect((await call(GET, undefined, started.data.jobId)).data).toMatchObject({ status: "ready_for_review", datasetName: "Leave policy" });
  });

  it("discards questions without charging", async () => {
    expect((await call(DELETE)).data).toEqual({ cancelled: true });
    expect((await call(commit, { revision: 0 })).status).toBe(400);
    expect(await balance()).toBe(100);
  });
});
