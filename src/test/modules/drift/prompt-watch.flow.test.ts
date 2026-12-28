import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb.js";
import { runQueuedJobs } from "../../helpers/job-queue.js";
import { migration042JobQueue } from "../../../lib/db/migrations/042-job-queue.js";
import { migration046DriftPromptWatches } from "../../../lib/db/migrations/046-drift-prompt-watches.js";
import { BILLING_ACCOUNTS_COLLECTION, CREDIT_USAGE_RECORDS_COLLECTION, TIER_LIMITS } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../../lib/modules/system-config/system-config.schema.js";
import { PROJECTS_COLLECTION } from "../../../lib/modules/projects/project.schema.js";
import { pausedProjectIds, projectActivity, projectContents } from "../../../lib/modules/projects/project-activity.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { JOB_QUEUE_COLLECTION } from "../../../lib/modules/job-queue/job-queue.schema.js";
import { QUICK_COMPARES_COLLECTION } from "../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.schema.js";
import { DRIFT_ALERTS_COLLECTION, DRIFT_CONFIGS_COLLECTION } from "../../../lib/features/drift/workflows/watch/drift.schema.js";
import { DRIFT_PROMPT_WATCHES_COLLECTION, PromptWatchError } from "../../../lib/features/drift/workflows/prompt-check/prompt-watch.schema.js";
import { answerChanged, chosenAnswer, PromptWatchService, validThreshold } from "../../../lib/features/drift/workflows/prompt-check/prompt-watch.service.js";
import { DriftRepository } from "../../../lib/features/drift/workflows/watch/drift.repository.js";
import { queueDuePromptChecks, runDuePromptChecks } from "../../../lib/features/drift/workflows/prompt-check/prompt-check-scheduler.js";
import { runDueDriftScans } from "../../../lib/features/drift/workflows/watch/drift-scheduler.js";
import { INFERENCE_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/inference-model.schema.js";
import { scanNewModelsForPromptWatches } from "../../../lib/features/drift/workflows/prompt-check/prompt-watch-new-models.js";

let db: Db;
let orgId: ObjectId;
let projectId: ObjectId;
const ctx = { headers: new Headers(), actorId: new ObjectId() };
const PROMPT = "Write a short apology email for an outage.";
// What the default mock scenario answers, so an unchanged model reads as the same answer.
const SAME_ANSWER = `Mock output from acme/alpha: ${PROMPT}`;

beforeAll(async () => {
  db = await setupTestDb();
  await migration042JobQueue.up(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  await migration046DriftPromptWatches.up(db);
  orgId = new ObjectId();
  projectId = new ObjectId();
  await db.collection(PROJECTS_COLLECTION).insertOne({ _id: projectId, organizationId: orgId, name: "Watched", status: "active" });
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Watch Org",
    slug: "watch-org",
    ownerId: ctx.actorId,
    plan: "enterprise",
    featureFlags: {},
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "enterprise",
    limits: TIER_LIMITS.enterprise,
    usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance: 10,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  await db.collection(SYSTEM_CONFIG_COLLECTION).insertMany([
    { key: "enableDriftMonitoring", value: true, valueType: "boolean", scope: "org", scopeId: orgId.toString() },
    { key: "platformModels.driftSimilarity", value: "acme/embed", valueType: "string", scope: "global" },
  ]);
});

async function comparison(overrides: Record<string, unknown> = {}) {
  const _id = new ObjectId();
  await db.collection(QUICK_COMPARES_COLLECTION).insertOne({
    _id,
    organizationId: orgId,
    projectId,
    teamId: null,
    categoryId: "text-generation",
    prompt: PROMPT,
    models: [
      { inferenceId: "acme/alpha", displayName: "Alpha", providerSlug: "acme" },
      { inferenceId: "acme/beta", displayName: "Beta", providerSlug: "acme" },
    ],
    outputs: [
      { inferenceId: "acme/alpha", text: SAME_ANSWER },
      { inferenceId: "acme/beta", text: "Beta's answer" },
    ],
    status: "completed",
    currentRunId: "run-1",
    winnerInferenceId: "acme/alpha",
    choice: { name: "Outage apology emails", chosenAt: new Date() },
    progress: { completed: 2, total: 2 },
    creditsEstimated: 2,
    creditsCharged: 2,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  });
  return _id;
}

async function balance() {
  return (await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId }))?.creditBalance;
}

describe("rules", () => {
  it("reads a changed answer below the threshold", () => {
    expect(answerChanged(0.84, 0.85)).toBe(true);
    expect(answerChanged(0.85, 0.85)).toBe(false);
  });

  it("defaults and bounds the threshold", () => {
    expect(validThreshold(undefined)).toBe(0.85);
    expect(validThreshold("0.9")).toBe(0.9);
    expect(() => validThreshold(0.2)).toThrow(PromptWatchError);
    expect(() => validThreshold(1)).toThrow(/between 0.5 and 0.99/);
  });

  it("needs a model choice with an answer", () => {
    expect(() => chosenAnswer({ winnerInferenceId: undefined } as never)).toThrow(/Choose a model/);
  });
});

describe("model choice watch", () => {
  it("lists the watches of several projects at once, and only theirs", async () => {
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(await comparison(), {}, ctx);
    expect((await service.listByProjects([projectId])).map((item) => item._id.toString())).toEqual([watch._id.toString()]);
    expect(await service.listByProjects([new ObjectId()])).toEqual([]);
    expect(await service.listByProjects([])).toEqual([]);
  });

  it("lists choices nobody watches yet, without archived comparisons or ones with no choice", async () => {
    const service = new PromptWatchService(db, orgId);
    await service.enable(await comparison(), {}, ctx);
    const unwatched = await comparison({ choice: { name: "Not watched", chosenAt: new Date() } });
    await comparison({ archivedAt: new Date() });
    await comparison({ winnerInferenceId: undefined, choice: undefined });
    await comparison({ projectId: new ObjectId() });
    expect(await service.unwatchedChoices(projectId)).toEqual([
      { quickCompareId: unwatched.toString(), choiceName: "Not watched", model: { inferenceId: "acme/alpha", displayName: "Alpha", providerSlug: "acme" } },
    ]);
  });

  it("lists open alerts on approved models only, and reads the schedule without creating one", async () => {
    const repo = new DriftRepository(db, orgId);
    expect(await repo.findConfig()).toBeNull();
    expect(await db.collection(DRIFT_CONFIGS_COLLECTION).countDocuments({})).toBe(0);
    const base = { organizationId: orgId, projectId, type: "pricing", message: "m", detectedAt: new Date() };
    await db.collection(DRIFT_ALERTS_COLLECTION).insertMany([
      { ...base, dedupeKey: "1", benchmarkId: new ObjectId(), status: "new" },
      { ...base, dedupeKey: "2", benchmarkId: new ObjectId(), status: "dismissed" },
      { ...base, dedupeKey: "3", quickCompareId: new ObjectId(), status: "new" },
      { ...base, dedupeKey: "4", benchmarkId: new ObjectId(), status: "new", projectId: new ObjectId() },
    ]);
    expect((await repo.openBenchmarkAlerts(projectId)).map((alert) => alert.dedupeKey)).toEqual(["1"]);
  });

  it("watches the chosen answer, charges one credit per check, and reads an unchanged answer as the same", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(id, {}, ctx);
    expect(watch).toMatchObject({ choiceName: "Outage apology emails", enabled: true, similarityThreshold: 0.85 });
    expect(watch.model.inferenceId).toBe("acme/alpha");
    expect(watch.baseline).toMatchObject({ text: SAME_ANSWER, source: "comparison" });
    // Turning a watch on gives the org a drift schedule.
    expect(await db.collection(DRIFT_CONFIGS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(1);

    const queued = await service.queueCheck(watch._id, { trigger: "manual", actorId: ctx.actorId, mockScenario: "success-fast" });
    expect(queued.lastCheck).toMatchObject({ status: "queued", creditsCharged: 1 });
    expect(await balance()).toBe(9);
    await expect(service.queueCheck(watch._id, { trigger: "manual" })).rejects.toMatchObject({ code: "CONFLICT" });

    await runQueuedJobs(db);
    const done = await service.findById(watch._id);
    expect(done?.lastCheck).toMatchObject({ status: "same", similarity: 1, embeddingModel: "acme/embed" });
    expect(done?.baseline.embedding?.length).toBeGreaterThan(0);
    expect(await db.collection(DRIFT_ALERTS_COLLECTION).countDocuments({})).toBe(0);
    expect(await balance()).toBe(9);
  });

  it("raises one output_changed alert per baseline, refreshes it, and clears it when the new answer is accepted", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(id, { similarityThreshold: 0.9 }, ctx);

    await service.queueCheck(watch._id, { trigger: "manual", mockScenario: "changed-output" });
    await runQueuedJobs(db);
    const changed = await service.findById(watch._id);
    expect(changed?.lastCheck?.status).toBe("changed");
    expect(changed?.lastCheck?.similarity).toBeLessThan(0.9);
    const alerts = await db.collection(DRIFT_ALERTS_COLLECTION).find({}).toArray();
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      type: "output_changed",
      source: "comparison",
      status: "new",
      quickCompareId: id,
      promptWatchId: watch._id,
      outputComparison: { choiceName: "Outage apology emails", baselineText: SAME_ANSWER, threshold: 0.9 },
    });
    expect(alerts[0]?.benchmarkId).toBeUndefined();

    // A second changed check refreshes the same alert.
    await service.queueCheck(watch._id, { trigger: "manual", mockScenario: "changed-output" });
    await runQueuedJobs(db);
    expect(await db.collection(DRIFT_ALERTS_COLLECTION).countDocuments({})).toBe(1);
    const refreshed = await db.collection(DRIFT_ALERTS_COLLECTION).findOne({});
    expect(refreshed?.outputComparison?.checkId).toBe((await service.findById(watch._id))?.lastCheck?.id);

    const accepted = await service.acceptLatest(id, ctx);
    expect(accepted.baseline).toMatchObject({ source: "check" });
    expect(accepted.baseline.text).toMatch(/^A rewritten reply/);
    expect(accepted.baseline.embedding).toBeUndefined();
    // The check stays as it ran, marked as accepted.
    expect(accepted.lastCheck).toMatchObject({ status: "changed", acceptedAt: expect.any(Date) });
    expect((await db.collection(DRIFT_ALERTS_COLLECTION).findOne({}))?.status).toBe("resolved");

    // The same new answer now reads as the same.
    await service.queueCheck(watch._id, { trigger: "manual", mockScenario: "changed-output" });
    await runQueuedJobs(db);
    expect((await service.findById(watch._id))?.lastCheck?.status).toBe("same");
  });

  it("refunds a failed check once", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(id, {}, ctx);
    await service.queueCheck(watch._id, { trigger: "manual", mockScenario: "all-fail" });
    expect(await balance()).toBe(9);
    await runQueuedJobs(db);
    const failed = await service.findById(watch._id);
    expect(failed?.lastCheck).toMatchObject({ status: "failed", refunded: true });
    expect(failed?.lastCheck?.errorMessage).toMatch(/Mock model failure/);
    expect(await balance()).toBe(10);
    await service.failCheck(watch._id, failed!.lastCheck!.id, "again");
    expect(await balance()).toBe(10);
    const refunds = await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({ organizationId: orgId, reason: "refund" }).toArray();
    expect(refunds).toHaveLength(1);
    const charge = await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).findOne({ organizationId: orgId, reason: "drift_monitor" });
    expect(refunds[0].createdBy).toEqual(charge?.createdBy);
  });

  it("records a check it can't pay for without queuing it", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne({ organizationId: orgId }, { $set: { creditBalance: 0 } });
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(id, {}, ctx);
    await expect(service.queueCheck(watch._id, { trigger: "manual" })).rejects.toThrow();
    const after = await service.findById(watch._id);
    expect(after?.lastCheck).toMatchObject({ status: "failed", creditsCharged: 0 });
    expect(after?.lastCheck?.errorMessage).toMatch(/Not enough credits/);
    expect(await db.collection(JOB_QUEUE_COLLECTION).countDocuments({})).toBe(0);
  });

  it("stops at a project's monthly credit limit", async () => {
    await db.collection("creditLimits").insertOne({ organizationId: orgId, scope: "project", targetId: projectId, monthlyCredits: 0 });
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(await comparison(), {}, ctx);
    await expect(service.queueCheck(watch._id, { trigger: "manual" })).rejects.toThrow(/Monthly credit limit reached/);
    expect((await service.findById(watch._id))?.lastCheck).toMatchObject({
      status: "failed", errorMessage: expect.stringMatching(/monthly credit limit of the project .* is reached/),
    });
    expect(await balance()).toBe(10);
  });

  it("keeps the baseline when turned on again, and re-bases when the choice moves to another model", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    const first = await service.enable(id, {}, ctx);
    await service.disable(id, ctx);
    const again = await service.enable(id, {}, ctx);
    expect(again.baseline.capturedAt.getTime()).toBe(first.baseline.capturedAt.getTime());

    await db.collection(QUICK_COMPARES_COLLECTION).updateOne({ _id: id }, { $set: { winnerInferenceId: "acme/beta" } });
    const moved = await service.enable(id, {}, ctx);
    expect(moved.model.inferenceId).toBe("acme/beta");
    expect(moved.baseline.text).toBe("Beta's answer");
  });

  it("refuses a comparison without a model choice", async () => {
    const id = await comparison({ winnerInferenceId: undefined, choice: undefined });
    await expect(new PromptWatchService(db, orgId).enable(id, {}, ctx)).rejects.toThrow(/Choose a model/);
    expect(await db.collection(DRIFT_PROMPT_WATCHES_COLLECTION).countDocuments({})).toBe(0);
  });
});

describe("schedule", () => {
  const inDays = (days: number) => new Date(Date.now() + days * 86_400_000);

  it("queues one check per enabled watch, skips one above the cap, and leaves off watches alone", async () => {
    const service = new PromptWatchService(db, orgId);
    const on = await service.enable(await comparison(), {}, ctx);
    const off = await service.enable(await comparison(), {}, ctx);
    await service.disable(off.quickCompareId, ctx);

    const configs = db.collection(DRIFT_CONFIGS_COLLECTION);
    await new DriftRepository(db, orgId).getConfig();
    await configs.updateOne({ organizationId: orgId }, { $set: { maxCreditsPerRun: 0.5 } });
    expect(await queueDuePromptChecks(db, orgId)).toEqual({ queued: 0, skipped: 1, failed: 0 });
    expect((await service.findById(on._id))?.lastCheck?.status).toBe("skipped");
    expect(await balance()).toBe(10);

    // A skipped check used its turn: raising the cap waits for the next one.
    await configs.updateOne({ organizationId: orgId }, { $unset: { maxCreditsPerRun: "" } });
    expect(await queueDuePromptChecks(db, orgId)).toEqual({ queued: 0, skipped: 0, failed: 0 });
    expect(await queueDuePromptChecks(db, orgId, inDays(1.01))).toEqual({ queued: 1, skipped: 0, failed: 0 });
    // Still queued a day later: left alone.
    expect(await queueDuePromptChecks(db, orgId, inDays(3))).toEqual({ queued: 0, skipped: 0, failed: 0 });
    expect((await service.findById(off._id))?.lastCheck).toBeUndefined();
  });

  it("pauses everything in an archived or deleted project, and resumes on restore", async () => {
    const service = new PromptWatchService(db, orgId);
    const id = await comparison();
    const watch = await service.enable(id, {}, ctx);
    await service.watchNewModels(id, true, ctx);
    const projects = db.collection(PROJECTS_COLLECTION);
    const none = { queued: 0, skipped: 0, failed: 0 };

    await projects.updateOne({ _id: projectId }, { $set: { status: "archived" } });
    expect([...(await pausedProjectIds(db, orgId, [projectId, null]))]).toEqual([projectId.toString()]);
    expect(await queueDuePromptChecks(db, orgId)).toEqual(none);
    expect((await scanNewModelsForPromptWatches(db, orgId)).watchesScanned).toBe(0);
    await expect(service.queueCheck(watch._id, { trigger: "manual" })).rejects.toThrow(/archived/);
    expect(await balance()).toBe(10);

    await projects.updateOne({ _id: projectId }, { $set: { status: "active" } });
    expect(await projectActivity(db, orgId, projectId)).toEqual({ answerChecks: 1, newModelWatches: 1, approvedWatches: 0, activeRuns: [] });
    expect(await projectContents(db, orgId, projectId)).toEqual({ comparisons: 1, benchmarks: 0, datasets: 0, prompts: 0 });
    expect((await queueDuePromptChecks(db, orgId)).queued).toBe(1);

    await db.collection(DRIFT_PROMPT_WATCHES_COLLECTION).updateOne({ _id: watch._id }, { $unset: { lastCheck: "", lastScheduledAt: "" } });
    await projects.deleteOne({ _id: projectId });
    expect(await queueDuePromptChecks(db, orgId)).toEqual(none);
  });

  it("does nothing while drift monitoring is off for the org", async () => {
    const service = new PromptWatchService(db, orgId);
    await service.enable(await comparison(), {}, ctx);
    await db.collection(SYSTEM_CONFIG_COLLECTION).deleteMany({ key: "enableDriftMonitoring" });
    expect(await queueDuePromptChecks(db, orgId)).toEqual({ queued: 0, skipped: 0, failed: 0 });
  });

  it("runs from the maintenance pass, not the drift scan", async () => {
    const service = new PromptWatchService(db, orgId);
    const watch = await service.enable(await comparison(), {}, ctx);
    await runDueDriftScans(db, new Date());
    expect((await service.findById(watch._id))?.lastCheck).toBeUndefined();
    expect(await runDuePromptChecks(db)).toEqual({ queued: 1, skipped: 0, failed: 0 });
    expect((await service.findById(watch._id))?.lastCheck).toMatchObject({ status: "queued", trigger: "scheduled" });
  });
});

describe("new model watch", () => {
  const later = (minutes: number) => new Date(Date.now() + minutes * 60_000);

  async function registry(rows: Array<{ id: string; price: number; capabilities?: string[]; createdAt?: Date; status?: string }>) {
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany(rows.map((row) => ({
      id: row.id,
      name: row.id.split("/")[1]!.toUpperCase(),
      providerSlug: row.id.split("/")[0],
      status: row.status ?? "active",
      capabilities: row.capabilities ?? ["Text-to-text", "Chat"],
      pricing: { input1kTokens: row.price / 2, output1kTokens: row.price / 2, currency: "USD" },
      createdAt: row.createdAt ?? new Date("2026-01-01T00:00:00Z"),
      updatedAt: new Date(),
    })));
  }

  it("watches for new models without the answer check, and never charges or queues a run", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    const watch = await service.watchNewModels(id, true, ctx);
    expect(watch).toMatchObject({ enabled: false, similarityThreshold: 0.85, newModels: { enabled: true, reportedIds: [], found: [] } });
    expect(await db.collection(DRIFT_CONFIGS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(1);

    await registry([
      { id: "acme/alpha", price: 0.01 },
      { id: "acme/cheaper", price: 0.005, createdAt: later(1) },
      { id: "acme/same-price", price: 0.01, createdAt: later(2) },
      { id: "acme/pricier", price: 0.02, createdAt: later(1) },
      { id: "acme/embedder", price: 0.001, capabilities: ["Embedding"], createdAt: later(1) },
      { id: "acme/old", price: 0.001 },
    ]);
    expect(await scanNewModelsForPromptWatches(db, orgId)).toEqual({ watchesScanned: 1, alertsCreated: 1 });
    const scanned = await service.findById(watch._id);
    expect(scanned?.newModels?.found.map((row) => row.inferenceId)).toEqual(["acme/same-price", "acme/cheaper"]);
    expect(scanned?.newModels?.found[1]).toMatchObject({ price: 0.005, chosenPrice: 0.01 });
    expect(scanned?.newModels?.reportedIds.sort()).toEqual(["acme/cheaper", "acme/same-price"]);
    const alert = await db.collection(DRIFT_ALERTS_COLLECTION).findOne({ type: "new_model" });
    expect(alert).toMatchObject({ source: "comparison", severity: "info", promptWatchId: watch._id, quickCompareId: id });
    expect(alert?.message).toMatch(/2 new models match/);
    expect(alert?.newModels).toHaveLength(2);

    // Each model is reported once; a later model gets its own alert.
    expect(await scanNewModelsForPromptWatches(db, orgId)).toEqual({ watchesScanned: 1, alertsCreated: 0 });
    await registry([{ id: "acme/later", price: 0.004, createdAt: later(3) }]);
    expect((await scanNewModelsForPromptWatches(db, orgId)).alertsCreated).toBe(1);
    expect((await service.findById(watch._id))?.newModels?.found[0]?.inferenceId).toBe("acme/later");

    expect(await balance()).toBe(10);
    expect(await queueDuePromptChecks(db, orgId)).toEqual({ queued: 0, skipped: 0, failed: 0 });
    expect(await db.collection(JOB_QUEUE_COLLECTION).countDocuments({})).toBe(0);
  });

  it("resolves the alerts once every found model is dismissed", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    await service.watchNewModels(id, true, ctx);
    await registry([
      { id: "acme/alpha", price: 0.01 },
      { id: "acme/one", price: 0.001, createdAt: later(1) },
      { id: "acme/two", price: 0.001, createdAt: later(1) },
    ]);
    await scanNewModelsForPromptWatches(db, orgId);
    await service.dismissNewModel(id, "acme/one", ctx);
    expect((await db.collection(DRIFT_ALERTS_COLLECTION).findOne({ type: "new_model" }))?.status).toBe("new");
    const empty = await service.dismissNewModel(id, "acme/two", ctx);
    expect(empty.newModels?.found).toEqual([]);
    expect((await db.collection(DRIFT_ALERTS_COLLECTION).findOne({ type: "new_model" }))?.status).toBe("resolved");
    await expect(service.dismissNewModel(id, "acme/two", ctx)).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("resolves the open alert when turned off, and keeps the models it found", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    await service.watchNewModels(id, true, ctx);
    await registry([{ id: "acme/alpha", price: 0.01 }, { id: "acme/one", price: 0.001, createdAt: later(1) }]);
    await scanNewModelsForPromptWatches(db, orgId);
    const off = await service.watchNewModels(id, false, ctx);
    expect(off.newModels?.found.map((row) => row.inferenceId)).toEqual(["acme/one"]);
    expect((await db.collection(DRIFT_ALERTS_COLLECTION).findOne({ type: "new_model" }))?.status).toBe("resolved");
  });

  it("only reads models that can read images when the comparison had files", async () => {
    const id = await comparison({ attachments: [{ fileId: "f1", name: "a.png", mimeType: "image/png" }] });
    const service = new PromptWatchService(db, orgId);
    const watch = await service.watchNewModels(id, true, ctx);
    await registry([
      { id: "acme/alpha", price: 0.01 },
      { id: "acme/blind", price: 0.001, createdAt: later(1) },
      { id: "acme/sees", price: 0.001, capabilities: ["Text-to-text", "Chat", "Vision"], createdAt: later(1) },
    ]);
    await scanNewModelsForPromptWatches(db, orgId);
    expect((await service.findById(watch._id))?.newModels?.found.map((row) => row.inferenceId)).toEqual(["acme/sees"]);
  });

  it("stops when turned off, keeps the answer check's state, and runs from the due drift scan", async () => {
    const id = await comparison();
    const service = new PromptWatchService(db, orgId);
    await service.enable(id, { similarityThreshold: 0.9 }, ctx);
    const both = await service.watchNewModels(id, true, ctx);
    expect(both).toMatchObject({ enabled: true, similarityThreshold: 0.9 });
    await registry([
      { id: "acme/alpha", price: 0.01 },
      { id: "acme/new", price: 0.001, createdAt: later(1) },
    ]);
    const off = await service.watchNewModels(id, false, ctx);
    expect(off).toMatchObject({ enabled: true, newModels: { enabled: false } });
    expect(off.newModels?.found).toEqual([]);
    expect(await scanNewModelsForPromptWatches(db, orgId)).toEqual({ watchesScanned: 0, alertsCreated: 0 });

    await service.watchNewModels(id, true, ctx);
    // Turned on again: counting starts now, so the model added while it was off isn't new any more…
    await db.collection(INFERENCE_MODELS_COLLECTION).updateOne({ id: "acme/new" }, { $set: { createdAt: later(5) } });
    // …unless it arrives after; the scheduled scan reports it.
    const scan = await runDueDriftScans(db, new Date());
    expect(scan.reduce((sum, row) => sum + row.alertsCreated, 0)).toBe(1);
  });
});

