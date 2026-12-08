import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../../test/helpers/mongodb";
import { startMockForTest } from "../../../../../../test/support/execution-plane/src/test-harness";
import type { MockHandle } from "../../../../../../test/support/execution-plane/src/server";
import { BenchmarkBackendClient } from "../../modules/benchmark-backend-client/benchmark-backend.client";
import { BILLING_ACCOUNTS_COLLECTION } from "../billing/workflows/accounts/billing.schema";
import {
  GOLDEN_DATASETS_COLLECTION,
  GOLDEN_DATASET_VERSIONS_COLLECTION,
} from "../golden-datasets/workflows/datasets/golden-dataset.schema";
import {
  BENCHMARKS_COLLECTION,
  BENCHMARK_RESULTS_COLLECTION,
} from "../benchmarks/workflows/runs/benchmark.schema";
import { QUICK_COMPARES_COLLECTION } from "../quick-compare/workflows/quick-compare/quick-compare.schema";
import { STAGED_MODELS_COLLECTION } from "../model-registry/workflows/catalog/model-registry.schema";
import { ORGANIZATIONS_COLLECTION } from "../../modules/organization/organization.schema";
import { SYSTEM_CONFIG_COLLECTION } from "../../modules/system-config/system-config.schema";
import { EXAMPLE_AUTO_RETRY_MS, ExampleShowcaseService, autoFillExamples } from "./example-showcase.service";
import {
  EXAMPLE_SHOWCASES_COLLECTION,
  ExampleInFlightError,
  type ExampleSetup,
} from "./example-showcase.schema";

const ENV_KEYS = [
  "MOCK_DEFAULT_SCENARIO",
  "OPENROUTER_API_KEY",
  "EXEC_OPENROUTER_API_KEY",
  "FEATURE_OPENROUTER_QUICK_COMPARE",
  "EXEC_FEATURE_OPENROUTER_QUICK_COMPARE",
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
  process.env.FEATURE_OPENROUTER_QUICK_COMPARE = "true";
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
    delete process.env.FEATURE_OPENROUTER_QUICK_COMPARE;
    const service = new ExampleShowcaseService(db);
    const cards = await service.generate(actor());
    expect(cards.length).toBeGreaterThan(0);
    expect(await db.collection(EXAMPLE_SHOWCASES_COLLECTION).countDocuments()).toBeGreaterThan(0);
  });

  it("fills examples automatically only once a superadmin exists, and retries failures after the back-off", async () => {
    process.env.MOCK_DEFAULT_SCENARIO = "success";
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.FEATURE_OPENROUTER_QUICK_COMPARE;
    expect(await autoFillExamples(db)).toMatchObject({ started: [], skipped: "no_superadmin" });

    const roleId = new ObjectId();
    await db.collection("roles").insertOne({ _id: roleId, name: "superadmin" });
    await db.collection("memberships").insertOne({ userId: new ObjectId(), organizationId: null, teamId: null, roleId });
    const first = await autoFillExamples(db);
    expect(first.started.length).toBeGreaterThan(0);

    // Whatever finished as failed stays put until the back-off passes.
    const examples = db.collection(EXAMPLE_SHOWCASES_COLLECTION);
    await examples.updateMany({}, { $set: { status: "failed", error: "boom", updatedAt: new Date() } });
    await examples.updateMany({}, { $unset: { sourceRunId: "" } });
    expect((await autoFillExamples(db)).started).toEqual([]);
    const later = new Date(Date.now() + EXAMPLE_AUTO_RETRY_MS + 1000);
    expect((await autoFillExamples(db, later)).started.length).toBe(first.started.length);
  });

  it("regenerates a completed example on request and refuses one that is running", async () => {
    process.env.MOCK_DEFAULT_SCENARIO = "success";
    const base = {
      kind: "benchmark",
      title: "Legal Summarization",
      description: "Summarize.",
      organizationId: new ObjectId(),
      createdBy: new ObjectId(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertMany([
      { ...base, key: "benchmark:LEGAL_SUMMARIZATION", scenarioId: "LEGAL_SUMMARIZATION", status: "completed", snapshot: { results: [] } },
      { ...base, key: "benchmark:DOC_QA", scenarioId: "DOC_QA", status: "running" },
    ]);
    const service = new ExampleShowcaseService(db);

    await expect(service.generate(actor(), { keys: ["benchmark:DOC_QA"] })).rejects.toBeInstanceOf(ExampleInFlightError);
    await service.generate(actor(), { keys: ["benchmark:LEGAL_SUMMARIZATION"] });
    const legal = await db.collection(EXAMPLE_SHOWCASES_COLLECTION).findOne({ key: "benchmark:LEGAL_SUMMARIZATION" });
    expect(legal?.snapshot).toBeUndefined();
    // Only the requested example was touched.
    expect(await db.collection(EXAMPLE_SHOWCASES_COLLECTION).countDocuments()).toBe(2);

    const reviewed = await service.inspect("benchmark", "LEGAL_SUMMARIZATION");
    expect(reviewed.key).toBe("benchmark:LEGAL_SUMMARIZATION");
    expect((await service.inspect("model-match", "IMAGE_GENERATION")).status).toBe("missing");
  });

  it("refuses to clear while a job is running", async () => {
    const orgId = new ObjectId();
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "benchmark:TOPIC_CLASSIFICATION",
      kind: "benchmark",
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
      key: "benchmark:TOPIC_CLASSIFICATION",
    });
    expect(still?.status).toBe("running");
  });

  it("leaves a completed snapshot, including the RAG judge, on a second generate", async () => {
    useLiveEnv();
    const judgeModelId = new ObjectId().toString();
    const setup = completedSetup(new ObjectId().toString(), judgeModelId);
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "benchmark:DOC_QA",
      kind: "benchmark",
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
    const docQa = cards.find((card) => card.key === "benchmark:DOC_QA");
    expect(docQa?.status).toBe("completed");
    const stored = await db.collection(EXAMPLE_SHOWCASES_COLLECTION).findOne({
      key: "benchmark:DOC_QA",
    });
    expect(stored?.snapshot).toMatchObject({ judgeModelId });
    expect(stored?.setup).toMatchObject({ judgeModelId });
    const opened = await service.get("benchmark", "DOC_QA");
    expect(opened.snapshot).toMatchObject({ judgeModelId });
  });

  it("quotes a project run, then creates a 3-row dataset and spends credits", async () => {
    const orgId = new ObjectId();
    const teamId = new ObjectId();
    const projectId = new ObjectId();
    const modelId = new ObjectId();
    const now = new Date();
    await db.collection("projects").insertOne({
      _id: projectId,
      organizationId: orgId,
      teamId,
      name: "Ticket routing",
      requirements: { taskType: "general" },
      visibility: "team",
      createdBy: new ObjectId(),
      createdAt: now,
      updatedAt: now,
    });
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
      key: "enableCustomBenchmark",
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
        maxProjects: -1,
        maxGoldenDatasets: -1,
        maxDatasetStorageMb: -1,
        maxBenchmarksPerMonth: -1,
        maxRecommendationsPerMonth: -1,
      },
      usage: { currentSeats: 0, benchmarksThisMonth: 0, datasetStorageUsedMb: 0 },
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
      leaderboardScores: {},
      deploymentOptions: [],
      compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
      status: "active",
      dataQuality: "complete",
      organizationId: orgId,
      createdAt: now,
      updatedAt: now,
    });
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "benchmark:TOPIC_CLASSIFICATION",
      kind: "benchmark",
      scenarioId: "TOPIC_CLASSIFICATION",
      title: "Topic Classification",
      description: "Classify a support request into a topic and a queue.",
      status: "completed",
      setup: {
        ...completedSetup(modelId.toString()),
        categoryId: "structured-outputs",
      },
      snapshot: {
        results: [
          {
            sampleIndex: 0,
            modelId: modelId.toString(),
            input: "Where is my invoice?",
            expectedOutput: "billing",
            actualOutput: "billing",
            scores: { accuracy: 1 },
          },
        ],
      },
      organizationId: new ObjectId(),
      createdBy: new ObjectId(),
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    });

    const client = new BenchmarkBackendClient(mock.url, "test-token");
    const service = new ExampleShowcaseService(db, { benchmarkBackend: client });
    const adapted = await service.startProjectRun({
      orgId, projectId, teamId: teamId.toString(), kind: "benchmark",
      scenarioId: "TOPIC_CLASSIFICATION", confirm: false, adapt: true, actor: actor(),
    });
    expect(adapted).toMatchObject({ copied: true, benchmarkId: expect.any(String) });
    if (!("copied" in adapted) || !adapted.benchmarkId) throw new Error("Draft was not created");
    const adaptedId = new ObjectId(adapted.benchmarkId);
    const adaptedDraft = await db.collection(BENCHMARKS_COLLECTION).findOne({ _id: adaptedId });
    expect(adaptedDraft).toMatchObject({ status: "draft", shortlistedModelIds: [modelId.toString()] });
    expect(adaptedDraft?.datasetId).toBeFalsy();
    expect(await db.collection(BENCHMARKS_COLLECTION).countDocuments({ definitionId: adaptedId })).toBe(0);
    const quote = await service.startProjectRun({
      orgId,
      projectId,
      teamId: teamId.toString(),
      kind: "benchmark",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      actor: actor(),
    });
    if (!("confirmRequired" in quote) || !quote.confirmRequired) throw new Error("Run quote was not returned");
    expect(quote.credits).toBeGreaterThan(0);
    expect(quote.rowCount).toBe(3);
    expect(await db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);

    const started = await service.startProjectRun({
      orgId,
      projectId,
      teamId: teamId.toString(),
      kind: "benchmark",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: true,
      actor: actor(),
    });
    if (!("confirmRequired" in started) || started.confirmRequired || !started.benchmarkId) {
      throw new Error("Example run was not started");
    }
    const startedRun = await db.collection(BENCHMARKS_COLLECTION).findOne({ definitionId: new ObjectId(started.benchmarkId) });
    expect(startedRun?.config?.metrics).toContain("routing_ticket_pass");

    const dataset = await db.collection(GOLDEN_DATASETS_COLLECTION).findOne({
      organizationId: orgId,
      sampleId: "example:TOPIC_CLASSIFICATION:routing",
    });
    expect(dataset).toBeTruthy();
    const version = await db.collection(GOLDEN_DATASET_VERSIONS_COLLECTION).findOne({
      datasetId: dataset?._id,
    });
    expect(version?.samples).toHaveLength(3);
    const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
    expect(account?.creditBalance).toBeLessThan(40);

    const copied = await service.startProjectRun({
      orgId,
      projectId,
      teamId: teamId.toString(),
      kind: "benchmark",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      copy: true,
      actor: actor(),
    });
    expect(copied).toMatchObject({ copied: true });
    if ("copied" in copied && copied.benchmarkId) {
      const draft = await db.collection(BENCHMARKS_COLLECTION).findOne({
        _id: new ObjectId(copied.benchmarkId),
      });
      expect(draft?.kind).toBe("definition");
      expect(draft?.status).toBe("draft");
      expect(draft?.shortlistedModelIds).toEqual([modelId.toString()]);
      expect(String(draft?.datasetId)).not.toBe(String(dataset?._id));
      const copyDataset = await db.collection(GOLDEN_DATASETS_COLLECTION).findOne({
        _id: draft?.datasetId,
      });
      expect(copyDataset?.sampleId).toBeUndefined();
      const run = await db.collection(BENCHMARKS_COLLECTION).findOne({
        organizationId: orgId,
        kind: "run",
        definitionId: draft?._id,
      });
      expect(run?.status).toBe("completed");
      expect(run?.runTrigger).toBe("example_copy");
      const storedResults = await db.collection(BENCHMARK_RESULTS_COLLECTION).find({
        benchmarkId: run?._id,
      }).toArray();
      expect(storedResults).toHaveLength(1);
      expect(storedResults[0]?.actualOutput).toBe("billing");
    }
    const showcase = await db.collection(EXAMPLE_SHOWCASES_COLLECTION).findOne({
      key: "benchmark:TOPIC_CLASSIFICATION",
    });
    expect(showcase?.status).toBe("completed");
    expect(showcase?.snapshot).toMatchObject({
      results: [expect.objectContaining({ actualOutput: "billing" })],
    });
    const afterCopy = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
    expect(afterCopy?.creditBalance).toBe(account?.creditBalance);

    const again = await service.startProjectRun({
      orgId,
      projectId,
      teamId: teamId.toString(),
      kind: "benchmark",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      copy: true,
      actor: actor(),
    });
    expect(again).toMatchObject({ copied: true });
    if ("copied" in copied && "copied" in again) {
      expect(again.benchmarkId).toBeTruthy();
      expect(again.benchmarkId).not.toBe(copied.benchmarkId);
    }
    expect(
      await db.collection(GOLDEN_DATASETS_COLLECTION).countDocuments({
        organizationId: orgId,
        sampleId: { $exists: false },
      }),
    ).toBe(2);
  }, 20_000);

  it("copies a model match into a new completed entry and leaves the example alone", async () => {
    const orgId = new ObjectId();
    const teamId = new ObjectId();
    const projectId = new ObjectId();
    const now = new Date();
    await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
      _id: orgId,
      name: "Acme",
      slug: `acme-${orgId.toString()}`,
      plan: "enterprise",
      status: "active",
      createdAt: now,
      updatedAt: now,
    });
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
      key: "enableQuickCompare",
      value: { mode: "all", tenantIds: [] },
      valueType: "json",
      scope: "global",
    });
    await db.collection(EXAMPLE_SHOWCASES_COLLECTION).insertOne({
      key: "model-match:TOPIC_CLASSIFICATION",
      kind: "model-match",
      scenarioId: "TOPIC_CLASSIFICATION",
      title: "Topic Classification",
      description: "Classify a support request into a topic and a queue.",
      status: "completed",
      setup: {
        categoryId: "structured-outputs",
        prompt: "Classify this support request.",
        inferenceIds: ["gpt-test"],
        modelIds: [],
        modelNames: ["GPT Test"],
        rowCount: 1,
        runner: "mock",
      },
      snapshot: {
        models: [
          {
            inferenceId: "gpt-test",
            displayName: "GPT Test",
            providerSlug: "openai",
            rank: 1,
            finalScore: 0.9,
          },
        ],
        outputs: [{ inferenceId: "gpt-test", text: "{\"topic\":\"billing\"}" }],
        runner: "mock",
      },
      organizationId: new ObjectId(),
      createdBy: new ObjectId(),
      createdAt: now,
      updatedAt: now,
      completedAt: now,
    });

    const service = new ExampleShowcaseService(db);
    const first = await service.startProjectRun({
      orgId,
      projectId,
      teamId: teamId.toString(),
      kind: "model-match",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      copy: true,
      actor: actor(),
    });
    const second = await service.startProjectRun({
      orgId,
      projectId,
      teamId: teamId.toString(),
      kind: "model-match",
      scenarioId: "TOPIC_CLASSIFICATION",
      confirm: false,
      copy: true,
      actor: actor(),
    });
    expect(first).toMatchObject({ copied: true });
    expect(second).toMatchObject({ copied: true });
    if (!("copied" in first) || !("copied" in second)) return;
    expect(first.matchId).toBeTruthy();
    expect(second.matchId).not.toBe(first.matchId);
    const match = await db.collection(QUICK_COMPARES_COLLECTION).findOne({
      _id: new ObjectId(first.matchId),
    });
    expect(match?.status).toBe("completed");
    expect(match?.creditsCharged).toBe(0);
    expect(match?.prompt).toBe("Classify this support request.");
    expect(match?.outputs?.[0]?.text).toBe("{\"topic\":\"billing\"}");
    expect(match?.runner).toBe("mock");
    const example = await db.collection(EXAMPLE_SHOWCASES_COLLECTION).findOne({
      key: "model-match:TOPIC_CLASSIFICATION",
    });
    expect(example?.status).toBe("completed");
    expect(example?.snapshot).toMatchObject({
      outputs: [{ inferenceId: "gpt-test", text: "{\"topic\":\"billing\"}" }],
    });
  });
});
