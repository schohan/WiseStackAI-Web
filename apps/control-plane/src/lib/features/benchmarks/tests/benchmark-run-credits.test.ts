/**
 * Task 4.2 — Enforce credits in benchmark run.
 * Tests: estimateCreditCost, getEstimatedCreditCost, runBenchmark credit check/deduction/refund.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { startMockForTest } from "../../../../../../../test/support/execution-plane/src/test-harness";
import type { MockHandle } from "../../../../../../../test/support/execution-plane/src/server";
import { BenchmarkBackendClient } from "../../../modules/benchmark-backend-client/benchmark-backend.client";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../../../test/helpers/mongodb.js";
import { BillingRepository } from "../../billing/workflows/accounts/billing.repository.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../billing/workflows/accounts/billing.schema.js";
import { BenchmarkService } from "../workflows/runs/benchmark.service.js";
import { InsufficientCreditsError } from "../../billing/workflows/accounts/billing.schema.js";
import { BenchmarkRepository } from "../workflows/runs/benchmark.repository.js";
import {
  BENCHMARKS_COLLECTION,
} from "../workflows/runs/benchmark.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../golden-datasets/workflows/datasets/golden-dataset.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../model-registry/workflows/catalog/model-registry.schema.js";

let db: Db;
let mockBackend: MockHandle;
let testOrgId: ObjectId;
let teamId: ObjectId;
let datasetId: ObjectId;
let versionId: ObjectId;
let modelId1: ObjectId;
let modelId2: ObjectId;

const ctx = {
  headers: new Headers(),
  actorId: new ObjectId(),
};

beforeAll(async () => {
  db = await setupTestDb();
  mockBackend = await startMockForTest({ internalServiceToken: "test-token" });
});

afterAll(async () => {
  await mockBackend?.stop();
  await teardownTestDb();
});

function backendClient() {
  return new BenchmarkBackendClient(mockBackend.url, "test-token");
}

async function runAndSync(
  service: BenchmarkService,
  evalId: ObjectId,
) {
  await service.runBenchmark(evalId, ctx);
  for (let i = 0; i < 50; i++) {
    const doc = await service.syncFromBackend(evalId, ctx);
    if (doc?.status === "completed" || doc?.status === "failed") return doc;
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error("timeout waiting for benchmark completion");
}

beforeEach(async () => {
  await clearTestDb();
  testOrgId = new ObjectId();
  teamId = new ObjectId();
  datasetId = new ObjectId();
  versionId = new ObjectId();
  modelId1 = new ObjectId();
  modelId2 = new ObjectId();
});

function insertBillingAccount(orgId: ObjectId, creditBalance: number) {
  return db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "starter",
    limits: {
      maxSeats: 10,
      maxTeams: 3,
      maxProjectsPerTeam: 10,
      maxWorkspaces: -1,
      maxGoldenDatasets: 5,
      maxDatasetStorageMb: 100,
      maxBenchmarksPerMonth: 50,
      maxRecommendationsPerMonth: -1,
    },
    usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

function insertDatasetAndVersion(orgId: ObjectId, sampleCount: number) {
  const now = new Date();
  const samples = Array.from({ length: sampleCount }, (_, i) => ({
    input: `input-${i}`,
    expectedOutput: `expected-${i}`,
  }));
  return Promise.all([
    db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
      _id: datasetId,
      organizationId: orgId,
      teamId,
      name: "Test Dataset",
      currentVersion: 1,
      versions: [
        {
          version: 1,
          versionId,
          sampleCount,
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
    }),
    db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).insertOne({
      _id: versionId,
      datasetId,
      organizationId: orgId,
      version: 1,
      samples,
      metadata: {
        sampleCount,
        avgInputLength: 10,
        avgOutputLength: 10,
      },
      storageSizeMb: 0,
      status: "ready",
      createdBy: ctx.actorId,
      createdAt: now,
    }),
  ]);
}

const minimalModelPricing = {
  input1kTokens: 0.01,
  output1kTokens: 0.02,
  currency: "USD",
};
const minimalCompliance = {
  hipaa: false,
  gdpr: false,
  soc2: false,
  dataResidency: [] as string[],
};
const minimalLeaderboardScores = {};

function insertModels(orgId: ObjectId) {
  const providerId = new ObjectId();
  const now = new Date();
  return db.collection(STAGED_MODELS_COLLECTION).insertMany([
    {
      _id: modelId1,
      providerId,
      identifier: "model-1",
      displayName: "Model 1",
      capabilities: [],
      contextWindow: 4096,
      pricing: minimalModelPricing,
      leaderboardScores: minimalLeaderboardScores,
      deploymentOptions: [],
      compliance: minimalCompliance,
      status: "active",
      dataQuality: "complete",
      organizationId: orgId,
      createdAt: now,
      updatedAt: now,
    },
    {
      _id: modelId2,
      providerId,
      identifier: "model-2",
      displayName: "Model 2",
      capabilities: [],
      contextWindow: 4096,
      pricing: minimalModelPricing,
      leaderboardScores: minimalLeaderboardScores,
      deploymentOptions: [],
      compliance: minimalCompliance,
      status: "active",
      dataQuality: "complete",
      organizationId: orgId,
      createdAt: now,
      updatedAt: now,
    },
  ]);
}

function insertQueuedBenchmark(orgId: ObjectId, modelIds: ObjectId[]) {
  const now = new Date();
  return db.collection(BENCHMARKS_COLLECTION).insertOne({
    organizationId: orgId,
    teamId,
    name: "Test Eval",
    datasetId,
    datasetVersion: 1,
    modelIds,
    config: { metrics: ["accuracy"], runsPerSample: 1 },
    status: "queued",
    createdBy: ctx.actorId,
    createdAt: now,
    updatedAt: now,
  });
}

describe("BenchmarkService (Task 4.2 — credits in run)", () => {
  describe("estimateCreditCost()", () => {
    it("returns models × samples (1 credit per model-sample)", () => {
      expect(BenchmarkService.estimateCreditCost(2, 3)).toBe(6);
      expect(BenchmarkService.estimateCreditCost(1, 10)).toBe(10);
      expect(BenchmarkService.estimateCreditCost(0, 5)).toBe(0);
      expect(BenchmarkService.estimateCreditCost(4, 0)).toBe(0);
    });
  });

  describe("getEstimatedCreditCost()", () => {
    it("returns estimatedCredits, modelCount, sampleCount for a queued benchmark", async () => {
      await insertDatasetAndVersion(testOrgId, 4);
      const { insertedId: evalId } = await insertQueuedBenchmark(testOrgId, [
        modelId1,
        modelId2,
      ]);

      const service = new BenchmarkService(db, testOrgId);
      const estimate = await service.getEstimatedCreditCost(evalId);

      expect(estimate.estimatedCredits).toBe(8);
      expect(estimate.modelCount).toBe(2);
      expect(estimate.sampleCount).toBe(4);
      expect(estimate.outcomes?.evalRuns).toBe(1);
    });

    it("throws BenchmarkNotFoundError when benchmark does not exist", async () => {
      const service = new BenchmarkService(db, testOrgId);
      const bogusId = new ObjectId();
      await expect(service.getEstimatedCreditCost(bogusId)).rejects.toThrow(
        /not found/,
      );
    });
  });

  describe("runBenchmark() — credit check and deduction", () => {
    it("throws InsufficientCreditsError when balance is less than estimated cost", async () => {
      await insertBillingAccount(testOrgId, 5);
      await insertDatasetAndVersion(testOrgId, 5);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertQueuedBenchmark(testOrgId, [
        modelId1,
        modelId2,
      ]);
      const service = new BenchmarkService(db, testOrgId, {
        backendClient: backendClient(),
      });

      const err = await service.runBenchmark(evalId, ctx).catch((e: unknown) => e);
      expect(err).toBeInstanceOf(InsufficientCreditsError);
      expect((err as InsufficientCreditsError).balance).toBe(5);
      expect((err as InsufficientCreditsError).required).toBe(10);

      // The run is marked failed with a credits reason, and nothing was charged.
      const failed = await new BenchmarkRepository(db, testOrgId).findById(evalId);
      expect(failed?.status).toBe("failed");
      expect(failed?.errorMessage?.toLowerCase()).toContain("credit");
      expect(await new BillingRepository(db, testOrgId).getBalance()).toBe(5);
    });

    it("deducts credits on success and records usage with benchmarkId", async () => {
      await insertBillingAccount(testOrgId, 100);
      await insertDatasetAndVersion(testOrgId, 3);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertQueuedBenchmark(testOrgId, [
        modelId1,
        modelId2,
      ]);
      const service = new BenchmarkService(db, testOrgId, {
        backendClient: backendClient(),
      });

      const completed = await runAndSync(service, evalId);

      expect(completed.status).toBe("completed");
      const billingRepo = new BillingRepository(db, testOrgId);
      const balance = await billingRepo.getBalance();
      expect(balance).toBe(100 - 6);

      const history = await billingRepo.getUsageHistory({
        benchmarkId: evalId,
        reason: "benchmark_run",
      });
      expect(history.length).toBe(1);
      expect(history[0].amount).toBe(-6);
      expect(history[0].benchmarkId?.toString()).toBe(evalId.toString());
    });

    it("refunds credits when run fails after deduction", async () => {
      await insertBillingAccount(testOrgId, 100);
      await insertDatasetAndVersion(testOrgId, 2);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertQueuedBenchmark(testOrgId, [
        modelId1,
      ]);
      const saveResultsSpy = vi
        .spyOn(BenchmarkRepository.prototype, "saveResults")
        .mockRejectedValueOnce(new Error("Simulated failure"));
      try {
        const service = new BenchmarkService(db, testOrgId, {
          backendClient: backendClient(),
        });
        await service.runBenchmark(evalId, ctx);
        // Saving the results fails: sync marks the run failed and refunds instead of throwing.
        let status = "";
        for (let i = 0; i < 50 && status !== "failed"; i++) {
          status = (await service.syncFromBackend(evalId, ctx))?.status ?? "";
          if (status !== "failed") await new Promise((r) => setTimeout(r, 80));
        }
        expect(status).toBe("failed");
        expect(saveResultsSpy).toHaveBeenCalled();
        const failed = await new BenchmarkRepository(db, testOrgId).findById(evalId);
        expect(failed?.failureSource).toBe("result_persist");

        const billingRepo = new BillingRepository(db, testOrgId);
        const balance = await billingRepo.getBalance();
        expect(balance).toBe(100);

        const history = await billingRepo.getUsageHistory({});
        const refund = history.find((r) => r.reason === "refund" && r.amount === 2);
        expect(refund).toBeDefined();
        expect(refund?.referenceId).toBe(evalId.toString());
      } finally {
        saveResultsSpy.mockRestore();
      }
    });
  });

  describe("runBenchmark() — zero cost", () => {
    it("runs without deducting when modelCount or sampleCount is 0", async () => {
      await insertBillingAccount(testOrgId, 0);
      await insertDatasetAndVersion(testOrgId, 0);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertQueuedBenchmark(testOrgId, [
        modelId1,
      ]);
      const service = new BenchmarkService(db, testOrgId, {
        backendClient: backendClient(),
      });

      const completed = await runAndSync(service, evalId);

      expect(completed?.status).toBe("completed");
      const billingRepo = new BillingRepository(db, testOrgId);
      const balance = await billingRepo.getBalance();
      expect(balance).toBe(0);
      const history = await billingRepo.getUsageHistory({});
      expect(history).toHaveLength(0);
    });
  });
});
