import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../../test/helpers/mongodb";
import { startMockForTest } from "../../../../mocks/execution-plane/src/test-harness";
import type { MockHandle } from "../../../../mocks/execution-plane/src/server";
import { EvaluationBackendClient } from "../../modules/evaluation-backend-client/evaluation-backend.client";
import { BILLING_ACCOUNTS_COLLECTION } from "../billing/workflows/accounts/billing.schema";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../golden-datasets/workflows/datasets/golden-dataset.schema";
import { EVALUATIONS_COLLECTION } from "../evaluations/workflows/runs/evaluation.schema";
import { STAGED_MODELS_COLLECTION } from "../model-registry/workflows/catalog/model-registry.schema";
import { ORGANIZATIONS_COLLECTION } from "../../modules/organization/organization.schema";
import { SYSTEM_CONFIG_COLLECTION } from "../../modules/system-config/system-config.schema";
import { ExampleShowcaseService } from "./example-showcase.service";
import {
  EXAMPLE_SHOWCASES_COLLECTION,
  ExampleInFlightError,
  type ExampleSetup,
} from "./example-showcase.schema";

const ENV_KEYS = [
  "MOCK_DEFAULT_SCENARIO",
  "OPENROUTER_API_KEY",
  "EXEC_OPENROUTER_API_KEY",
  "FEATURE_OPENROUTER_MODEL_MATCHER",
  "EXEC_FEATURE_OPENROUTER_MODEL_MATCHER",
  "FEATURE_OPENROUTER_TRIALS",
  "EXEC_FEATURE_OPENROUTER_TRIALS",
] as const;

let db: Db;
let mock: MockHandle;
let savedEnv: Record<string, string | undefined>;

const actor = () => ({ actorId: new ObjectId(), headers: new Headers() });

function rememberEnv(): Record<string, string | undefined> {
  return Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
}

function restoreEnv(saved: Record<string, string | undefined>): void {
  for (const key of ENV_KEYS) {
    const value = saved[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
}

function useLiveEnv(): void {
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.OPENROUTER_API_KEY = "sk-test";
  process.env.FEATURE_OPENROUTER_MODEL_MATCHER = "true";
}

function completedSetup(modelId: string, judgeModelId?: string): ExampleSetup {
  return {
    categoryId: "text-generation",
    prompt: "Answer from the passages.",
    metrics: judgeModelId
      ? ["accuracy", "completeness", "faithfulness"]
      : ["accuracy", "formatCompliance"],
    inferenceIds: [],
    modelIds: [modelId],
    modelNames: ["GPT Test"],
    ...(judgeModelId ? { judgeModelId } : {}),
    rowCount: 3,
  };
}

beforeAll(async () => {
  db = await setupTestDb();
  mock = await startMockForTest({ internalServiceToken: "test-token" });
  savedEnv = rememberEnv();
});

afterAll(async () => {
  await mock.stop();
  await teardownTestDb();
});

afterEach(() => {
  restoreEnv(savedEnv);
});

beforeEach(async () => {
  await clearTestDb();
  restoreEnv(savedEnv);
});

describe("example showcase cache", () => {
  it("generates example jobs while mock mode is on", async () => {
    process.env.MOCK_DEFAULT_SCENARIO = "success";
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.FEATURE_OPENROUTER_MODEL_MATCHER;
    const service = new ExampleShowcaseService(db);
    const cards = await service.generate(actor());
    expect(cards.length).toBeGreaterThan(0);
    expect(await db.collection(EXAMPLE_SHOWCASES_COLLECTION).countDocuments()).toBeGreaterThan(0);
  });

  it("refuses to clear while a job is running", async () => {
    const orgId = new ObjectId();
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "evaluation:TOPIC_CLASSIFICATION",
      kind: "evaluation",
      scenarioId: "TOPIC_CLASSIFICATION",
      title: "Topic Classification",
      description: "Classify a support request.",
      status: "running",
      organizationId: orgId,
      createdBy: new ObjectId(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const service = new ExampleShowcaseService(db);
    await expect(service.clear(actor())).rejects.toBeInstanceOf(ExampleInFlightError);
    const still = await db.collection(EXAMPLE_SHOWCASES_COLLECTION).findOne({
      key: "evaluation:TOPIC_CLASSIFICATION",
    });
    expect(still?.status).toBe("running");
  });

  it("leaves a completed snapshot, including the RAG judge, on a second generate", async () => {
    useLiveEnv();
    const judgeModelId = new ObjectId().toString();
    const setup = completedSetup(new ObjectId().toString(), judgeModelId);
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "evaluation:DOC_QA",
      kind: "evaluation",
      scenarioId: "DOC_QA",
      title: "Document Q&A",
      description: "Answer a question from the passages that were retrieved for it.",
      status: "completed",
      setup,
      snapshot: {
        judgeModelId,
        metrics: setup.metrics,
        modelNames: setup.modelNames,
        results: [],
      },
      organizationId: new ObjectId(),
      createdBy: new ObjectId(),
      createdAt: new Date(),
      updatedAt: new Date(),
      completedAt: new Date(),
    });

    const service = new ExampleShowcaseService(db);
    const cards = await service.generate(actor());
    const docQa = cards.find((card) => card.key === "evaluation:DOC_QA");
    expect(docQa?.status).toBe("completed");
    const stored = await db.collection(EXAMPLE_SHOWCASES_COLLECTION).findOne({
      key: "evaluation:DOC_QA",
    });
    expect(stored?.snapshot).toMatchObject({ judgeModelId });
    expect(stored?.setup).toMatchObject({ judgeModelId });
    const opened = await service.get("evaluation", "DOC_QA");
    expect(opened.snapshot).toMatchObject({ judgeModelId });
  });

  it("quotes a workspace run, then creates a 3-row dataset and spends credits", async () => {
    const orgId = new ObjectId();
    const teamId = new ObjectId();
    const workspaceId = new ObjectId();
    const modelId = new ObjectId();
    const now = new Date();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      name: "Acme",
      slug: "acme",
      plan: "enterprise",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableCustomEvaluation",
      value: { mode: "all", tenantIds: [] },
      valueType: "json",
      scope: "global",
    });
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: orgId,
      plan: "enterprise",
      limits: {
        maxSeats: 100,
        maxTeams: 20,
        maxProjectsPerTeam: 50,
        maxWorkspaces: -1,
        maxGoldenDatasets: -1,
        maxDatasetStorageMb: -1,
        maxEvaluationsPerMonth: -1,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, evaluationsThisMonth: 0, datasetStorageUsedMb: 0 },
      creditBalance: 40,
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      _id: modelId,
      providerId: new ObjectId(),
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
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "evaluation:TOPIC_CLASSIFICATION",
      kind: "evaluation",
      scenarioId: "TOPIC_CLASSIFICATION",
      title: "Topic Classification",
      description: "Classify a support request into a topic and a queue.",
      status: "completed",
      setup: {
        ...completedSetup(modelId.toString()),
        categoryId: "structured-outputs",
      },
      snapshot: { results: [] },
      organizationId: new ObjectId(),
      createdBy: new ObjectId(),
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    });

    const client = new EvaluationBackendClient(mock.url, "test-token");
    const service = new ExampleShowcaseService(db, { evaluationBackend: client });
    const quote = await service.startWorkspaceRun({
      orgId,
      workspaceId,
      teamId: teamId.toString(),
      kind: "evaluation",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      actor: actor(),
    });
    expect(quote.confirmRequired).toBe(true);
    if (quote.confirmRequired) {
      expect(quote.credits).toBeGreaterThan(0);
      expect(quote.rowCount).toBe(3);
    }
    expect(await db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);

    const started = await service.startWorkspaceRun({
      orgId,
      workspaceId,
      teamId: teamId.toString(),
      kind: "evaluation",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: true,
      actor: actor(),
    });
    expect(started.confirmRequired).toBe(false);
    if (!started.confirmRequired) expect(started.evaluationId).toBeTruthy();

    const dataset = await db.collection(GOLDEN_DATASETS_COLLECTION).findOne({
      organizationId: orgId,
      sampleId: "example:TOPIC_CLASSIFICATION",
    });
    expect(dataset).toBeTruthy();
    const version = await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).findOne({
      datasetId: dataset?._id,
    });
    expect(version?.samples).toHaveLength(3);
    const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBeLessThan(40);

    const copied = await service.startWorkspaceRun({
      orgId,
      workspaceId,
      teamId: teamId.toString(),
      kind: "evaluation",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      copy: true,
      actor: actor(),
    });
    expect(copied).toMatchObject({ copied: true });
    if ("copied" in copied && copied.evaluationId) {
      const draft = await db.collection(EVALUATIONS_COLLECTION).findOne({
        _id: new ObjectId(copied.evaluationId),
      });
      expect(draft?.kind).toBe("definition");
      expect(draft?.shortlistedModelIds).toEqual([modelId.toString()]);
      expect(String(draft?.datasetId)).toBe(String(dataset?._id));
    }
    const afterCopy = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
    expect(afterCopy?.creditBalance).toBe(account?.creditBalance);
  }, 20_000);
});
