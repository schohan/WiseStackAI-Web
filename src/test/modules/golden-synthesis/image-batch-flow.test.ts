/**
 * Integration: document images sent the way the dataset page sends them, read by the worker, added
 * to the dataset and charged once, whatever goes wrong in between.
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

vi.mock("../../../lib/db-config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/db-config")>()),
  getMongoDb: () => db,
}));
vi.mock("../../../lib/middleware", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../lib/middleware")>()),
  requireAuth: async () => ({ user: { id: userId.toString() } }),
  resolveTenantContext: async () => orgId,
  requirePermission: async () => undefined,
}));
vi.mock("../../../lib/config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../lib/config")>();
  return { ...original, features: { ...original.features, goldenSynthesis: true } };
});
vi.mock("../../../lib/modules/platform-models/platform-models", () => ({
  resolvePlatformModel: async () => ({ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai" }),
}));

const { migration042JobQueue } = await import("../../../lib/db/migrations/042-job-queue.js");
const { GoldenSynthesisService } = await import("../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.service.js");
const { GoldenDatasetService } = await import("../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service.js");
const { generationSpentThisMonth } = await import("../../../lib/modules/ai-defaults/ai-defaults.js");
const { POST: startJob, GET: listDrafts } = await import("../../../pages/api/orgs/[orgId]/datasets/synthesis-jobs/index");
const { GET: getJob, DELETE: cancelJob } = await import("../../../pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/index");
const { POST: commitJob } = await import("../../../pages/api/orgs/[orgId]/datasets/synthesis-jobs/[jobId]/commit");
const { GET: imageBatches } = await import("../../../pages/api/orgs/[orgId]/datasets/[datasetId]/image-batches");

let datasetId: string;
let fileIds: string[];

const call = async (route: (context: APIContext) => Promise<Response>, params: Record<string, string>, body?: unknown, query = "") => {
  const url = new URL(`http://localhost/api${query}`);
  const request = new Request(url, body === undefined ? {} : { method: "POST", body: JSON.stringify(body) });
  const res = await route({ params: { orgId: orgId.toString(), ...params }, request, url } as unknown as APIContext);
  return { status: res.status, data: (await res.json()) as Record<string, any> };
};
/** Exactly what DatasetImageBatch.svelte sends. */
const start = () => call(startJob, {}, { mode: "from_images", projectId: projectId.toString(), datasetId, fileIds });
const balance = async () => (await db.collection("billingAccounts").findOne({ organizationId: orgId }))?.creditBalance;
const records = async () => {
  const service = new GoldenDatasetService(db, orgId);
  const dataset = await service.getDataset(new ObjectId(datasetId));
  return (await service.getVersionSamples(dataset!._id, dataset!.currentVersion, 0, 100)).samples;
};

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
    _id: projectId, organizationId: orgId, teamId: null, name: "Receipts", visibility: "org", createdBy: userId,
    requirements: { taskType: "general" }, createdAt: new Date(), updatedAt: new Date(),
  });
  await db.collection("billingAccounts").insertOne({ organizationId: orgId, creditBalance: 100 });
  const dataset = await new GoldenDatasetService(db, orgId).createDataset(
    { projectId: projectId.toString(), name: "Receipts", format: "json", taskType: "field_extraction", fieldSchema: [{ name: "total", type: "money" }] } as never,
    [{ id: "old", kind: "structured_output", input: "Read it", expected: { type: "equals", value: { total: "1.00" } }, environment: {}, metadata: {}, tags: [] }],
    ctx,
  );
  datasetId = dataset._id.toString();
  const files = ["a.png", "b.png"].map((name) => ({
    _id: new ObjectId(), organizationId: orgId, teamId: null, createdBy: userId, originalName: name, mimeType: "image/png", sizeBytes: 3,
    storageProvider: "local", storageKey: name, status: "uploaded", purpose: "case_file", createdAt: new Date(), updatedAt: new Date(),
  }));
  await db.collection("datasetSourceDocuments").insertMany(files);
  fileIds = files.map((file) => file._id.toString());
});

describe("adding document images", () => {
  it("adds the records from the worker, charges for them, and keeps the batch off the Datasets list", async () => {
    const started = await start();
    expect(started.status).toBe(201);
    const { jobId } = started.data;
    expect((await call(imageBatches, { datasetId })).data).toMatchObject({ jobIds: [jobId], blocked: null, allowance: { balance: 100 } });
    expect((await call(listDrafts, {}, undefined, `?projectId=${projectId}`)).data.jobs).toEqual([]);

    await runQueuedJobs(db);
    const job = (await call(getJob, { jobId })).data;
    expect(job).toMatchObject({ status: "committed", resultVersion: 2, creditsCharged: 6, needsSave: false, fileIds });
    expect((await records()).map((record) => [record.id, record.reviewed])).toEqual([["old", undefined], [`${jobId}:1`, false], [`${jobId}:2`, false]]);
    expect(await balance()).toBe(94);
    expect((await call(imageBatches, { datasetId })).data.jobIds).toEqual([]);
  });

  it("gives the credits back when the records can't be saved, then adds them on a second try", async () => {
    const { jobId } = (await start()).data;
    const append = vi.spyOn(GoldenDatasetService.prototype, "appendSamples").mockRejectedValue(new Error("disk full"));
    await runQueuedJobs(db);
    expect((await call(getJob, { jobId })).data).toMatchObject({
      status: "ready_for_review", needsSave: true, errorMessage: "The records couldn't be saved. Try again.",
    });
    expect(await balance()).toBe(100);
    expect(await generationSpentThisMonth(db, orgId)).toBe(0);

    append.mockRestore();
    expect((await call(commitJob, { jobId }, {})).status).toBe(201);
    expect(await records()).toHaveLength(3);
    expect(await balance()).toBe(94);
    expect(await generationSpentThisMonth(db, orgId)).toBe(6);
  });

  it("says why when the credits ran out meanwhile, and charges nothing", async () => {
    const { jobId } = (await start()).data;
    await db.collection("billingAccounts").updateOne({ organizationId: orgId }, { $set: { creditBalance: 2 } });
    await runQueuedJobs(db);
    const job = (await call(getJob, { jobId })).data;
    expect(job.needsSave).toBe(true);
    expect(job.errorMessage).toMatch(/credits/i);
    expect(await balance()).toBe(2);
    expect(await records()).toHaveLength(1);
  });

  it("saves and charges once when two saves arrive together", async () => {
    const { jobId } = (await start()).data;
    const held = vi.spyOn(GoldenSynthesisService.prototype, "savePrefilled").mockResolvedValue();
    await runQueuedJobs(db);
    held.mockRestore();
    const statuses = (await Promise.all([1, 2, 3].map(() => call(commitJob, { jobId }, {})))).map((res) => res.status);
    expect(statuses.sort()).toEqual([201, 400, 400]);
    expect(await records()).toHaveLength(3);
    expect(await balance()).toBe(94);
  });

  it("finishes a save that was cut off after the records were added, without adding or charging twice", async () => {
    const { jobId } = (await start()).data;
    await runQueuedJobs(db);
    await db.collection("goldenSynthesisJobs").updateOne(
      { _id: new ObjectId(jobId as string) },
      { $set: { status: "ready_for_review", savingAt: new Date(Date.now() - 10 * 60_000) } },
    );
    expect((await call(commitJob, { jobId }, {})).status).toBe(201);
    expect(await records()).toHaveLength(3);
    expect(await balance()).toBe(94);
  });

  it("can be cancelled before it is saved, and not after", async () => {
    const first = (await start()).data.jobId;
    expect((await call(cancelJob, { jobId: first })).status).toBe(200);
    await runQueuedJobs(db);
    expect(await records()).toHaveLength(1);

    const second = (await start()).data.jobId;
    await runQueuedJobs(db);
    const late = await call(cancelJob, { jobId: second });
    expect(late.status).toBe(409);
    expect(late.data.error).toMatch(/Too late to cancel/);
    expect((await call(getJob, { jobId: second })).data.status).toBe("committed");
  });

  it("doesn't charge for an image that couldn't be read, and marks its record", async () => {
    const { jobId } = (await start()).data;
    const service = new GoldenSynthesisService(db, orgId);
    const [read, unread] = fileIds;
    await service.recordResult(new ObjectId(jobId as string), {
      draftSamples: [
        { input: "Read it", expectedOutput: "", documentId: read, extractedFields: { total: "4.00" } },
        { input: "Read it", expectedOutput: "", documentId: unread, extractedFields: {}, unread: true },
      ],
    });
    await service.savePrefilled(new ObjectId(jobId as string));
    expect(await balance()).toBe(97);
    const added = (await records()).slice(1);
    expect(added.map((record) => (record.metadata.synthesis as { unread?: boolean }).unread)).toEqual([undefined, true]);
  });

  it("refuses images when the organization requires a clean scan", async () => {
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { "settings.governance.pii.requireCleanScan": true } });
    expect((await call(imageBatches, { datasetId })).data.blocked).toMatch(/images can't be scanned/);
    const refused = await start();
    expect(refused.status).toBe(400);
    expect(refused.data.error).toMatch(/images can't be scanned/);
  });
});
