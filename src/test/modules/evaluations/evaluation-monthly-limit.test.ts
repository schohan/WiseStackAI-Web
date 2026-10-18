/**
 * Monthly evaluation cap uses billing account limits, not a hardcoded free:0.
 */
import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { EvaluationService } from "../../../lib/features/evaluations/workflows/runs/evaluation.service.js";
import { EvaluationLimitError } from "../../../lib/features/evaluations/workflows/runs/evaluation.schema.js";
import { EVALUATIONS_COLLECTION } from "../../../lib/features/evaluations/workflows/runs/evaluation.schema.js";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";

let db: Db;
let testOrgId: ObjectId;
let teamId: ObjectId;
let datasetId: ObjectId;
let versionId: ObjectId;
let modelId: ObjectId;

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
  modelId = new ObjectId();
});

function insertBillingAccount(
  orgId: ObjectId,
  maxEvaluationsPerMonth: number,
) {
  return db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
    organizationId: orgId,
    plan: "free",
    limits: {
      maxSeats: 5,
      maxTeams: 1,
      maxProjectsPerTeam: 3,
      maxWorkspaces: 3,
      maxGoldenDatasets: 0,
      maxDatasetStorageMb: 100,
      maxEvaluationsPerMonth,
      maxRecommendationsPerMonth: 5,
    },
    usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
    creditBalance: 0,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function insertDatasetAndModel(orgId: ObjectId) {
  const now = new Date();
  const providerId = new ObjectId();
  await db.collection(GOLDEN_DATASETS_COLLECTION).insertOne({
    _id: datasetId,
    organizationId: orgId,
    teamId,
    name: "Test Dataset",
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
    samples: [{ input: "in", expectedOutput: "out" }],
    metadata: { sampleCount: 1, avgInputLength: 2, avgOutputLength: 2 },
    storageSizeMb: 0,
    status: "ready",
    createdBy: ctx.actorId,
    createdAt: now,
  });
  await db.collection(STAGED_MODELS_COLLECTION).insertOne({
    _id: modelId,
    providerId,
    identifier: "model-1",
    displayName: "Model 1",
    capabilities: [],
    contextWindow: 4096,
    pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
    benchmarks: {},
    deploymentOptions: [],
    compliance: {
      hipaa: false,
      gdpr: false,
      soc2: false,
      dataResidency: [],
    },
    status: "active",
    dataQuality: "complete",
    organizationId: orgId,
    createdAt: now,
    updatedAt: now,
  });
}

const createInput = {
  teamId: "",
  name: "Limit test eval",
  datasetId: "",
  datasetVersion: 1,
  modelIds: [] as string[],
  config: { metrics: ["accuracy"], runsPerSample: 1 },
};

describe("EvaluationService — monthly evaluation limit", () => {
  it("allows create when billing maxEvaluationsPerMonth is 0 (credit-gated only)", async () => {
    await insertBillingAccount(testOrgId, 0);
    await insertDatasetAndModel(testOrgId);

    const service = new EvaluationService(db, testOrgId);
    const evaluation = await service.createEvaluation(
      {
        ...createInput,
        teamId: teamId.toString(),
        datasetId: datasetId.toString(),
        modelIds: [modelId.toString()],
      },
      ctx,
    );

    expect(evaluation.status).toBe("queued");
  });

  it("allows create when under billing monthly cap", async () => {
    await insertBillingAccount(testOrgId, 10);
    await insertDatasetAndModel(testOrgId);

    const service = new EvaluationService(db, testOrgId);
    await expect(
      service.createEvaluation(
        {
          ...createInput,
          teamId: teamId.toString(),
          datasetId: datasetId.toString(),
          modelIds: [modelId.toString()],
        },
        ctx,
      ),
    ).resolves.toBeDefined();
  });

  it("throws EvaluationLimitError when monthly cap is reached", async () => {
    await insertBillingAccount(testOrgId, 1);
    await insertDatasetAndModel(testOrgId);

    const now = new Date();
    await db.collection(EVALUATIONS_COLLECTION).insertOne({
      organizationId: testOrgId,
      teamId,
      name: "Existing",
      datasetId,
      datasetVersion: 1,
      modelIds: [modelId],
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      status: "completed",
      createdBy: ctx.actorId,
      createdAt: now,
      updatedAt: now,
    });

    const service = new EvaluationService(db, testOrgId);
    await expect(
      service.createEvaluation(
        {
          ...createInput,
          teamId: teamId.toString(),
          datasetId: datasetId.toString(),
          modelIds: [modelId.toString()],
        },
        ctx,
      ),
    ).rejects.toThrow(EvaluationLimitError);
  });
});
