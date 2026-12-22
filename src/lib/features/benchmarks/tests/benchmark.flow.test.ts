/**
 * Integration: a run is queued, a worker runs it with the mock model, and its results persist.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../../../test/helpers/mongodb.js";
import { runQueuedJobs } from "../../../../test/helpers/job-queue.js";
import { JobQueueRepository } from "../../../modules/job-queue/job-queue.repository.js";
import { JOB_QUEUE_COLLECTION } from "../../../modules/job-queue/job-queue.schema.js";
import { BENCHMARK_RUN_JOB } from "../workflows/runs/benchmark-job.schema.js";
import { BenchmarkService } from "../workflows/runs/benchmark.service.js";
import { BENCHMARKS_COLLECTION } from "../workflows/runs/benchmark.schema.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../billing/workflows/accounts/billing.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../golden-datasets/workflows/datasets/golden-dataset.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../model-registry/workflows/catalog/model-registry.schema.js";
import { logger } from "../../../shared/logger.js";
import { ComplianceService } from "../../../modules/compliance/compliance.service.js";

let db: Db;
let orgId: ObjectId;
let teamId: ObjectId;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  teamId = new ObjectId();
});

async function seedEvalFixtures() {
  const datasetId = new ObjectId();
  const versionId = new ObjectId();
  const modelId = new ObjectId();
  const providerId = new ObjectId();
  const now = new Date();

  await db.collection(STAGED_MODELS_COLLECTION).insertOne({
    _id: modelId,
    providerId,
    identifier: "gpt-test",
    displayName: "GPT Test",
    capabilities: [],
    contextWindow: 8192,
    pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
    leaderboardScores: {},
    deploymentOptions: [],
    compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
    status: "active",
    dataQuality: "complete",
    organizationId: orgId,
    createdAt: now,
    updatedAt: now,
  });

  await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
    _id: datasetId,
    organizationId: orgId,
    teamId,
    name: "Flow Dataset",
    currentVersion: 1,
    versions: [
      {
        version: 1,
        versionId,
        sampleCount: 2,
        storageSizeMb: 0,
        status: "ready",
        createdBy: ctx.actorId,
        createdAt: now,
      },
    ],
    format: "json",
    status: "active",
    createdAt: now,
    updatedAt: now,
  });

  await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
    _id: versionId,
    datasetId,
    organizationId: orgId,
    version: 1,
    samples: [
      { id: "case-a", kind: "text_generation", input: "a", expected: { type: "equals", value: "A" }, environment: {}, metadata: {}, tags: [] },
      { id: "case-b", kind: "text_generation", input: "b", expected: { type: "equals", value: "B" }, environment: {}, metadata: {}, tags: [] },
    ],
    metadata: { sampleCount: 2, avgInputLength: 1, avgOutputLength: 1 },
    storageSizeMb: 0,
    status: "ready",
    createdBy: ctx.actorId,
    createdAt: now,
  });

  const { insertedId: evalId } = await db.collection(BENCHMARKS_COLLECTION).insertOne({
    organizationId: orgId,
    teamId,
    name: "Flow Eval",
    datasetId,
    datasetVersion: 1,
    modelIds: [modelId],
    config: { metrics: ["accuracy"], runsPerSample: 1 },
    runMode: "full",
    benchmarkProject: "balanced",
    options: {
      enableConfidenceScoring: true,
      trackLatencyBreakdown: true,
      storeRawOutputs: true,
    },
    status: "queued",
    progress: { completed: 0, total: 2 },
    createdBy: ctx.actorId,
    createdAt: now,
    updatedAt: now,
  });

  return { evalId, modelId };
}

describe("benchmark async flow", () => {
  it.each([
    { policy: "without a residency restriction", excludeRecommendation: false },
    { policy: "with a region denied after submission", excludeRecommendation: true },
  ])("persists results and applies recommendation eligibility $policy", async ({ excludeRecommendation }) => {
    const { evalId, modelId } = await seedEvalFixtures();
    await db.collection("organizations").insertOne({ _id: orgId, plan: "enterprise" });
    await db.collection(STAGED_MODELS_COLLECTION).updateOne({ _id: modelId }, {
      $set: { "compliance.dataResidency": ["us-east-1"] },
    });
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: {
        maxSeats: 10,
        maxTeams: 3,
        maxProjects: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxBenchmarksPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 100,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new BenchmarkService(db, orgId);

    const afterSubmit = await service.runBenchmark(evalId, ctx);
    expect(afterSubmit.status).toBe("queued");
    if (excludeRecommendation) {
      await new ComplianceService(db, orgId).createPolicy({ name: "Blocked region", deniedRegions: ["us-east-1"] }, ctx);
    }

    const job = await db.collection(JOB_QUEUE_COLLECTION).findOne({ type: BENCHMARK_RUN_JOB });
    // The job names the run only; no key or case data is stored with it.
    expect(job?.payload).toEqual({ organizationId: orgId.toString(), benchmarkId: evalId.toString(), mock: true });
    await runQueuedJobs(db);
    const completed = await service.getBenchmark(evalId, ctx);

    expect(completed?.status).toBe("completed");
    expect(completed?.summary?.modelResults.length).toBeGreaterThan(0);
    expect(await db.collection("benchmarkUnitCheckpoints").countDocuments()).toBe(0);
    const recommendedModels = completed?.recommendations?.recommendations.map((entry) => entry.modelId);
    if (excludeRecommendation) expect(recommendedModels).toEqual([]);
    else expect(recommendedModels).toContain(String(modelId));

    const report = await service.getBenchmarkReport(evalId, ctx);
    expect(report.results.length).toBe(2);
  });

  it("never calls a model with no fixed price the cheapest or the best value", async () => {
    const { evalId, modelId } = await seedEvalFixtures();
    const priced = await db.collection(STAGED_MODELS_COLLECTION).findOne({ _id: modelId });
    const routerId = new ObjectId();
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      ...priced,
      _id: routerId,
      identifier: "auto",
      displayName: "Auto Router",
      pricing: { input1kTokens: -1000, output1kTokens: -1000, currency: "USD" },
    });
    await db.collection(BENCHMARKS_COLLECTION).updateOne({ _id: evalId }, { $set: { modelIds: [routerId, modelId], "progress.total": 4 } });
    await db.collection("organizations").insertOne({ _id: orgId, plan: "enterprise" });
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: { maxSeats: 10, maxTeams: 3, maxProjects: -1, maxGoldenDatasets: 5, maxDatasetStorageMb: 100, maxBenchmarksPerMonth: 50, maxRecommendationsPerMonth: -1 },
      usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 100,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new BenchmarkService(db, orgId);
    await service.runBenchmark(evalId, ctx);
    await runQueuedJobs(db);

    const completed = await service.getBenchmark(evalId, ctx);
    const picks = completed!.recommendations!.recommendations;
    expect(picks.filter((pick) => pick.tier !== "performance").map((pick) => pick.modelId)).toEqual([String(modelId), String(modelId)]);
    const { results } = await service.getBenchmarkReport(evalId, ctx);
    const routerCosts = results.filter((row) => row.modelId.equals(routerId)).map((row) => row.metadata.cost);
    expect(routerCosts).toEqual([null, null]);

    const charge = await db.collection("creditUsageRecords").findOne({ reason: "benchmark_run" });
    const line = charge!.models.find((row: { modelId: string }) => row.modelId === String(routerId));
    expect(line).not.toHaveProperty("input1kTokens");
    expect(line.credits).toBeLessThan(0);
  });

  it("names the benchmark and the run apart in its log lines, from web to worker", async () => {
    const { evalId } = await seedEvalFixtures();
    const definitionId = new ObjectId();
    await db.collection(BENCHMARKS_COLLECTION).updateOne({ _id: evalId }, { $set: { kind: "run", definitionId } });
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({ organizationId: orgId, plan: "starter", creditBalance: 100, status: "active" });
    const child = vi.spyOn(logger, "child");

    await new BenchmarkService(db, orgId).runBenchmark(evalId, ctx);
    await runQueuedJobs(db);

    const bound = child.mock.calls.map(([fields]) => fields as Record<string, unknown>).filter(({ workflow }) => workflow === "benchmark");
    child.mockRestore();
    expect(bound.map(({ step }) => step)).toEqual(["service.runBenchmark", "job.run"]);
    for (const fields of bound) {
      expect(fields).toMatchObject({ benchmarkId: definitionId.toString(), runId: evalId.toString() });
      // The logger adds the queue job's own id.
      expect(fields).not.toHaveProperty("jobId");
    }
  });

  it("fails a run whose job failed without recording it, and refunds its credits", async () => {
    const { evalId } = await seedEvalFixtures();
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: {
        maxSeats: 10,
        maxTeams: 3,
        maxProjects: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxBenchmarksPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 90,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const service = new BenchmarkService(db, orgId);

    await db.collection("creditUsageRecords").insertOne({
      organizationId: orgId,
      amount: -10,
      reason: "benchmark_run",
      benchmarkId: evalId,
      createdAt: new Date(),
    });
    // A worker that died: the queue closed the job, but its end hook never ran.
    const queue = new JobQueueRepository(db);
    const job = await queue.enqueue({ type: BENCHMARK_RUN_JOB, payload: { organizationId: orgId.toString(), benchmarkId: evalId.toString(), mock: true } });
    await db.collection(JOB_QUEUE_COLLECTION).updateOne(
      { _id: job._id },
      { $set: { status: "failed", lastError: "worker lost" }, $unset: { activeKey: "" } },
    );

    expect((await service.getBenchmark(evalId, ctx))?.status).toBe("failed");
    const saved = await db.collection(BENCHMARKS_COLLECTION).findOne({ _id: evalId });
    expect(saved?.completedAt).toBeTruthy();
    expect(saved?.errorMessage).toMatch(/Internal error/);
    expect(saved?.failureCode).toBe("execution_failed");
    expect(saved?.failureDetail).toBe("worker lost");
    expect(saved?.failureSource).toBe("worker");

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBeGreaterThan(90);
  });

  it("shows actionable failures while keeping provider details internal", async () => {
    const { evalId } = await seedEvalFixtures();
    const service = new BenchmarkService(db, orgId);
    const credit =
      "Insufficient credits for Acme: balance 1, required 12. Please top up or upgrade your plan.";
    await service.recordRunFailure(evalId, credit);
    const saved = await db.collection(BENCHMARKS_COLLECTION).findOne({ _id: evalId });
    expect(saved?.errorMessage).toBe(credit);
    expect(saved?.failureCode).toBe("insufficient_credits");
    expect(saved?.failureSource).toBe("worker");

    const { evalId: otherId } = await seedEvalFixtures();
    await service.recordRunFailure(otherId, "arcee-ai/trinity-mini is no longer available on OpenRouter");
    const hidden = await db.collection(BENCHMARKS_COLLECTION).findOne({ _id: otherId });
    expect(hidden?.status).toBe("failed");
    expect(String(hidden?.errorMessage)).toMatch(/selected model is no longer available/);
    expect(String(hidden?.errorMessage)).not.toContain("trinity");
    expect(hidden?.failureCode).toBe("execution_failed");
    expect(String(hidden?.failureDetail)).toContain("trinity");
  });

  it("cancels a queued run before a worker picks it up, and refunds its credits", async () => {
    const { evalId } = await seedEvalFixtures();
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: {
        maxSeats: 10,
        maxTeams: 3,
        maxProjects: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxBenchmarksPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 100,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new BenchmarkService(db, orgId);
    await service.runBenchmark(evalId, ctx);
    const charged = (await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId }))?.creditBalance;
    expect(charged).toBeLessThan(100);

    const cancelled = await service.cancelBenchmark(evalId, ctx);
    expect(cancelled.status).toBe("cancelled");
    expect((await db.collection(JOB_QUEUE_COLLECTION).findOne({ type: BENCHMARK_RUN_JOB }))?.status).toBe("cancelled");
    await runQueuedJobs(db);
    expect((await service.getBenchmark(evalId, ctx))?.status).toBe("cancelled");
    expect(await service.getBenchmarkReport(evalId, ctx).then((report) => report.results.length).catch(() => 0)).toBe(0);
    const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBe(100);
  });

  it("persists results when models omit compliance metadata", async () => {
    const datasetId = new ObjectId();
    const versionId = new ObjectId();
    const modelId = new ObjectId();
    const providerId = new ObjectId();
    const now = new Date();

    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      _id: modelId,
      providerId,
      identifier: "no-compliance",
      displayName: "No Compliance Meta",
      capabilities: [],
      contextWindow: 8192,
      pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
      leaderboardScores: {},
      deploymentOptions: [],
      status: "active",
      dataQuality: "complete",
      createdAt: now,
      updatedAt: now,
    });

    await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
      _id: datasetId,
      organizationId: orgId,
      teamId,
      name: "Flow Dataset",
      currentVersion: 1,
      versions: [
        {
          version: 1,
          versionId,
          sampleCount: 1,
          storageSizeMb: 0,
          status: "ready",
          createdBy: ctx.actorId,
          createdAt: now,
        },
      ],
      format: "json",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
      _id: versionId,
      datasetId,
      organizationId: orgId,
      version: 1,
      samples: [{ id: "case-a", kind: "text_generation", input: "a", expected: { type: "equals", value: "A" }, environment: {}, metadata: {}, tags: [] }],
      metadata: { sampleCount: 1, avgInputLength: 1, avgOutputLength: 1 },
      storageSizeMb: 0,
      status: "ready",
      createdBy: ctx.actorId,
      createdAt: now,
    });

    const { insertedId: evalId } = await db.collection(BENCHMARKS_COLLECTION).insertOne({
      organizationId: orgId,
      teamId,
      name: "Flow Eval",
      datasetId,
      datasetVersion: 1,
      modelIds: [modelId],
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      runMode: "full",
      benchmarkProject: "balanced",
      options: {
        enableConfidenceScoring: true,
        trackLatencyBreakdown: true,
        storeRawOutputs: true,
      },
      status: "queued",
      progress: { completed: 0, total: 1 },
      createdBy: ctx.actorId,
      createdAt: now,
      updatedAt: now,
    });

    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: {
        maxSeats: 10,
        maxTeams: 3,
        maxProjects: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxBenchmarksPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 100,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    const service = new BenchmarkService(db, orgId);
    await service.runBenchmark(evalId, ctx);
    await runQueuedJobs(db);
    const completed = await service.getBenchmark(evalId, ctx);

    expect(completed?.status).toBe("completed");
    expect(completed?.recommendations?.recommendations.length).toBeGreaterThan(0);
  });
});
