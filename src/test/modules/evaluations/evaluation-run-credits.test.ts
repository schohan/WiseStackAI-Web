/**
 * Task 4.2 — Enforce credits in evaluation run.
 * Tests: estimateCreditCost, getEstimatedCreditCost, runEvaluation credit check/deduction/refund.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BillingRepository } from "../../../lib/modules/billing/billing.repository.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../lib/modules/billing/billing.schema.js";
import { EvaluationService } from "../../../lib/modules/evaluations/evaluation.service.js";
import { InsufficientCreditsError } from "../../../lib/modules/billing/billing.schema.js";
import { EvaluationRepository } from "../../../lib/modules/evaluations/evaluation.repository.js";
import {
  EVALUATIONS_COLLECTION,
} from "../../../lib/modules/evaluations/evaluation.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../../lib/modules/golden-datasets/golden-dataset.schema.js";
import { MODELS_COLLECTION } from "../../../lib/modules/model-registry/model-registry.schema.js";

let db: Db;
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
});

afterAll(async () => {
  await teardownTestDb();
});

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
    plan: "team",
    limits: {
      maxSeats: 10,
      maxTeams: 3,
      maxProjectsPerTeam: 10,
      maxPresets: -1,
      maxGoldenDatasets: 5,
      maxDatasetStorageMb: 100,
      maxEvaluationsPerMonth: 50,
      maxRecommendationsPerMonth: -1,
    },
    usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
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
const minimalBenchmarks = {};

function insertModels(orgId: ObjectId) {
  const providerId = new ObjectId();
  const now = new Date();
  return db.collection(MODELS_COLLECTION).insertMany([
    {
      _id: modelId1,
      providerId,
      identifier: "model-1",
      displayName: "Model 1",
      capabilities: [],
      contextWindow: 4096,
      pricing: minimalModelPricing,
      benchmarks: minimalBenchmarks,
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
      benchmarks: minimalBenchmarks,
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

function insertPendingEvaluation(orgId: ObjectId, modelIds: ObjectId[]) {
  const now = new Date();
  return db.collection(EVALUATIONS_COLLECTION).insertOne({
    organizationId: orgId,
    teamId,
    name: "Test Eval",
    datasetId,
    datasetVersion: 1,
    modelIds,
    config: { metrics: ["accuracy"], runsPerSample: 1 },
    status: "pending",
    createdBy: ctx.actorId,
    createdAt: now,
    updatedAt: now,
  });
}

describe("EvaluationService (Task 4.2 — credits in run)", () => {
  describe("estimateCreditCost()", () => {
    it("returns models × samples (1 credit per model-sample)", () => {
      expect(EvaluationService.estimateCreditCost(2, 3)).toBe(6);
      expect(EvaluationService.estimateCreditCost(1, 10)).toBe(10);
      expect(EvaluationService.estimateCreditCost(0, 5)).toBe(0);
      expect(EvaluationService.estimateCreditCost(4, 0)).toBe(0);
    });
  });

  describe("getEstimatedCreditCost()", () => {
    it("returns estimatedCredits, modelCount, sampleCount for a pending evaluation", async () => {
      await insertDatasetAndVersion(testOrgId, 4);
      const { insertedId: evalId } = await insertPendingEvaluation(testOrgId, [
        modelId1,
        modelId2,
      ]);

      const service = new EvaluationService(db, testOrgId);
      const estimate = await service.getEstimatedCreditCost(evalId);

      expect(estimate).toEqual({
        estimatedCredits: 8,
        modelCount: 2,
        sampleCount: 4,
      });
    });

    it("throws EvaluationNotFoundError when evaluation does not exist", async () => {
      const service = new EvaluationService(db, testOrgId);
      const bogusId = new ObjectId();
      await expect(service.getEstimatedCreditCost(bogusId)).rejects.toThrow(
        /not found/,
      );
    });
  });

  describe("runEvaluation() — credit check and deduction", () => {
    it("throws InsufficientCreditsError when balance is less than estimated cost", async () => {
      await insertBillingAccount(testOrgId, 5);
      await insertDatasetAndVersion(testOrgId, 5);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertPendingEvaluation(testOrgId, [
        modelId1,
        modelId2,
      ]);
      const service = new EvaluationService(db, testOrgId);

      await expect(
        service.runEvaluation(evalId, ctx),
      ).rejects.toThrow(InsufficientCreditsError);

      const err = await service
        .runEvaluation(evalId, ctx)
        .catch((e) => e as InsufficientCreditsError);
      expect(err.balance).toBe(5);
      expect(err.required).toBe(10);
    });

    it("deducts credits on success and records usage with evaluationId", async () => {
      await insertBillingAccount(testOrgId, 100);
      await insertDatasetAndVersion(testOrgId, 3);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertPendingEvaluation(testOrgId, [
        modelId1,
        modelId2,
      ]);
      const service = new EvaluationService(db, testOrgId);

      const completed = await service.runEvaluation(evalId, ctx);

      expect(completed.status).toBe("completed");
      const billingRepo = new BillingRepository(db, testOrgId);
      const balance = await billingRepo.getBalance();
      expect(balance).toBe(100 - 6);

      const history = await billingRepo.getUsageHistory({
        evaluationId: evalId,
        reason: "evaluation_run",
      });
      expect(history.length).toBe(1);
      expect(history[0].amount).toBe(-6);
      expect(history[0].evaluationId?.toString()).toBe(evalId.toString());
    });

    it("refunds credits when run fails after deduction", async () => {
      await insertBillingAccount(testOrgId, 100);
      await insertDatasetAndVersion(testOrgId, 2);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertPendingEvaluation(testOrgId, [
        modelId1,
      ]);
      const saveResultsSpy = vi
        .spyOn(EvaluationRepository.prototype, "saveResults")
        .mockRejectedValueOnce(new Error("Simulated failure"));
      try {
        const service = new EvaluationService(db, testOrgId);
        await expect(service.runEvaluation(evalId, ctx)).rejects.toThrow(
          "Simulated failure",
        );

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

  describe("runEvaluation() — zero cost", () => {
    it("runs without deducting when modelCount or sampleCount is 0", async () => {
      await insertBillingAccount(testOrgId, 0);
      await insertDatasetAndVersion(testOrgId, 0);
      await insertModels(testOrgId);
      const { insertedId: evalId } = await insertPendingEvaluation(testOrgId, [
        modelId1,
      ]);
      const service = new EvaluationService(db, testOrgId);

      const completed = await service.runEvaluation(evalId, ctx);

      expect(completed.status).toBe("completed");
      const billingRepo = new BillingRepository(db, testOrgId);
      const balance = await billingRepo.getBalance();
      expect(balance).toBe(0);
      const history = await billingRepo.getUsageHistory({});
      expect(history).toHaveLength(0);
    });
  });
});
