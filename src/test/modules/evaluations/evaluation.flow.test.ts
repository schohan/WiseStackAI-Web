/**
 * Integration: Control Plane submits to mock evaluation backend, syncs status, persists results.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { startMockForTest } from "../../../../mocks/execution-plane/src/test-harness.js";
import type { MockHandle } from "../../../../mocks/execution-plane/src/server.js";
import { EvaluationBackendClient } from "../../../lib/modules/evaluation-backend-client/evaluation-backend.client.js";
import { EvaluationService } from "../../../lib/features/evaluations/workflows/runs/evaluation.service.js";
import { EVALUATIONS_COLLECTION } from "../../../lib/features/evaluations/workflows/runs/evaluation.schema.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";
import { ComplianceService } from "../../../lib/modules/compliance/compliance.service.js";

let db: Db;
let mock: MockHandle;
let orgId: ObjectId;
let teamId: ObjectId;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
  mock = await startMockForTest({ internalServiceToken: "test-token" });
});

afterAll(async () => {
  await mock.stop();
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
    benchmarks: {},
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
      { input: "a", expectedOutput: "A" },
      { input: "b", expectedOutput: "B" },
    ],
    metadata: { sampleCount: 2, avgInputLength: 1, avgOutputLength: 1 },
    storageSizeMb: 0,
    status: "ready",
    createdBy: ctx.actorId,
    createdAt: now,
  });

  const { insertedId: evalId } = await db.collection(EVALUATIONS_COLLECTION).insertOne({
    organizationId: orgId,
    teamId,
    name: "Flow Eval",
    datasetId,
    datasetVersion: 1,
    modelIds: [modelId],
    config: { metrics: ["accuracy"], runsPerSample: 1 },
    runMode: "full",
    evaluationPreset: "balanced",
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

describe("evaluation async flow", () => {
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
        maxProjectsPerTeam: 10,
        maxWorkspaces: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxEvaluationsPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 100,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const client = new EvaluationBackendClient(mock.url, "test-token");
    const service = new EvaluationService(db, orgId, { backendClient: client });

    const afterSubmit = await service.runEvaluation(evalId, ctx);
    expect(afterSubmit.status).toBe("queued");
    if (excludeRecommendation) {
      await new ComplianceService(db, orgId).createPolicy({ name: "Blocked region", deniedRegions: ["us-east-1"] }, ctx);
    }

    let completed = null;
    for (let i = 0; i < 40; i++) {
      completed = await service.syncFromBackend(evalId, ctx);
      if (completed?.status === "completed") break;
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(completed?.status).toBe("completed");
    expect(completed?.summary?.modelResults.length).toBeGreaterThan(0);
    const recommendedModels = completed?.recommendations?.recommendations.map((entry) => entry.modelId);
    if (excludeRecommendation) expect(recommendedModels).toEqual([]);
    else expect(recommendedModels).toContain(String(modelId));

    const report = await service.getEvaluationReport(evalId, ctx);
    expect(report.results.length).toBe(2);
  });

  it("marks orphaned queued runs failed when backend job is missing", async () => {
    const { evalId } = await seedEvalFixtures();
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: {
        maxSeats: 10,
        maxTeams: 3,
        maxProjectsPerTeam: 10,
        maxWorkspaces: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxEvaluationsPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 90,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const client = new EvaluationBackendClient(mock.url, "test-token");
    const service = new EvaluationService(db, orgId, { backendClient: client });

    const synced = await service.syncFromBackend(evalId, ctx);
    expect(synced?.status).toBe("failed");
    expect(synced?.completedAt).toBeTruthy();
    expect(synced?.errorMessage).toMatch(/Internal error/);
    expect(synced?.errorMessage).not.toMatch(/not found/i);
    expect(synced?.failureCode).toBe("execution_job_missing");
    expect(synced?.failureDetail).toBe("backend job not found");
    expect(synced?.failureSource).toBe("sync");

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBe(90);
  });

  it("shows a credit failure and hides other failure details", async () => {
    const { evalId } = await seedEvalFixtures();
    const service = new EvaluationService(db, orgId);
    const credit =
      "Insufficient credits for Acme: balance 1, required 12. Please top up or upgrade your plan.";
    const creditResult = await service.applyStatusCallback(evalId, {
      run_id: evalId.toString(),
      status: "failed",
      message: credit,
    });
    expect(creditResult).toBe("ok");
    const saved = await db.collection(EVALUATIONS_COLLECTION).findOne({ _id: evalId });
    expect(saved?.errorMessage).toBe(credit);
    expect(saved?.failureCode).toBe("insufficient_credits");
    expect(saved?.failureSource).toBe("status_callback");

    const { evalId: otherId } = await seedEvalFixtures();
    await service.applyStatusCallback(otherId, {
      run_id: otherId.toString(),
      status: "failed",
      message: "arcee-ai/trinity-mini is no longer available on OpenRouter",
    });
    const hidden = await db.collection(EVALUATIONS_COLLECTION).findOne({ _id: otherId });
    expect(hidden?.status).toBe("failed");
    expect(String(hidden?.errorMessage)).toMatch(/Internal error/);
    expect(String(hidden?.errorMessage)).not.toContain("trinity");
    expect(hidden?.failureCode).toBe("execution_failed");
    expect(String(hidden?.failureDetail)).toContain("trinity");
  });

  it("refunds credits when backend job disappears after a charged run", async () => {
    const { evalId } = await seedEvalFixtures();
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "starter",
      limits: {
        maxSeats: 10,
        maxTeams: 3,
        maxProjectsPerTeam: 10,
        maxWorkspaces: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxEvaluationsPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 90,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection("creditUsageRecords").insertOne({
      organizationId: orgId,
      amount: -10,
      reason: "evaluation_run",
      evaluationId: evalId,
      createdAt: new Date(),
    });

    const client = new EvaluationBackendClient(mock.url, "test-token");
    const service = new EvaluationService(db, orgId, { backendClient: client });

    const synced = await service.syncFromBackend(evalId, ctx);
    expect(synced?.status).toBe("failed");

    const account = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBeGreaterThan(90);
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
      benchmarks: {},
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
      samples: [{ input: "a", expectedOutput: "A" }],
      metadata: { sampleCount: 1, avgInputLength: 1, avgOutputLength: 1 },
      storageSizeMb: 0,
      status: "ready",
      createdBy: ctx.actorId,
      createdAt: now,
    });

    const { insertedId: evalId } = await db.collection(EVALUATIONS_COLLECTION).insertOne({
      organizationId: orgId,
      teamId,
      name: "Flow Eval",
      datasetId,
      datasetVersion: 1,
      modelIds: [modelId],
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      runMode: "full",
      evaluationPreset: "balanced",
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
        maxProjectsPerTeam: 10,
        maxWorkspaces: -1,
        maxGoldenDatasets: 5,
        maxDatasetStorageMb: 100,
        maxEvaluationsPerMonth: 50,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 100,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    const client = new EvaluationBackendClient(mock.url, "test-token");
    const service = new EvaluationService(db, orgId, { backendClient: client });
    await service.runEvaluation(evalId, ctx);

    let completed = null;
    for (let i = 0; i < 40; i++) {
      completed = await service.syncFromBackend(evalId, ctx);
      if (completed?.status === "completed") break;
      await new Promise((r) => setTimeout(r, 100));
    }

    expect(completed?.status).toBe("completed");
    expect(completed?.recommendations?.recommendations.length).toBeGreaterThan(0);
  });
});
