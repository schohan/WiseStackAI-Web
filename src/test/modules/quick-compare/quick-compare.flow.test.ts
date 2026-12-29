/**
 * Integration: a Quick Compare is queued, run by the in-process worker with mock models,
 * and its outputs, refunds and winner are recorded.
 */
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ObjectId, type Db } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { runQueuedJobs } from "../../helpers/job-queue.js";
import { captureLogs } from "../../helpers/logs.js";
import { withRequestContext } from "../../../lib/request-context.js";
import { migration042JobQueue } from "../../../lib/db/migrations/042-job-queue.js";
import { JOB_QUEUE_COLLECTION, type JobDocument } from "../../../lib/modules/job-queue/job-queue.schema.js";
import type { QuickCompareJobPayload } from "../../../lib/features/quick-compare/workflows/quick-compare/quick-compare-job.schema.js";
import {
  InsufficientCreditsError,
  QuickCompareService,
} from "../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.service.js";
import {
  QUICK_COMPARES_COLLECTION,
  QuickCompareInvalidStateError,
  type QuickCompareDocument,
  QuickCompareLiveCategoryUnsupportedError,
} from "../../../lib/features/quick-compare/workflows/quick-compare/quick-compare.schema.js";
import { PromptTemplateService } from "../../../lib/modules/prompts/prompt.service.js";
import { PromptNotFoundError } from "../../../lib/modules/prompts/prompt.schema.js";
import { BILLING_ACCOUNTS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { TIER_LIMITS } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { CREDIT_USAGE_RECORDS_COLLECTION } from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { SYSTEM_CONFIG_COLLECTION } from "../../../lib/modules/system-config/system-config.schema.js";
import { INFERENCE_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/inference-model.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema.js";
import { BENCHMARKS_COLLECTION } from "../../../lib/features/benchmarks/workflows/runs/benchmark.schema.js";
import { CaseFileService } from "../../../lib/features/golden-datasets/workflows/case-files/case-files.js";
import { DATASET_SOURCE_DOCUMENTS_COLLECTION } from "../../../lib/features/golden-synthesis/workflows/synthesis/golden-synthesis.schema.js";
import { BenchmarkScenarioNotFoundError } from "../../../lib/modules/benchmark-scenarios/benchmark-scenario.schema";

let db: Db;
let orgId: ObjectId;
let teamId: ObjectId;
let projectId: ObjectId;
const ctx = { headers: new Headers(), actorId: new ObjectId() };

beforeAll(async () => {
  db = await setupTestDb();
  await migration042JobQueue.up(db);
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
  teamId = new ObjectId();
  projectId = new ObjectId();
  await db.collection(SYSTEM_CONFIG_COLLECTION).insertOne({
    key: "enableQuickCompare",
    value: { mode: "all", tenantIds: [] },
    valueType: "json",
    scope: "global",
  });
});

function inferenceDoc(partial: Record<string, unknown>) {
  return {
    _id: new ObjectId(),
    status: "active",
    capabilities: ["Chat", "Text-to-text"],
    context_length: 128_000,
    pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
    leaderboardScores: {
      mmluPro: 70,
      gpqa: 70,
      ifBench: 70,
      artificialAnalysisIntelligenceIndex: 70,
    },
    releasedAt: new Date("2025-01-01T00:00:00Z"),
    ...partial,
  };
}

async function seedOrgAndBilling(creditBalance: number) {
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Trial Org",
    slug: "trial-org",
    ownerId: ctx.actorId,
    plan: "enterprise",
    settings: { defaultProjectConfig: {}, complianceRequirements: [], budgetThresholds: {} },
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
    creditBalance,
    status: "active",
    createdAt: new Date(),
    updatedAt: new Date(),
  });
}

async function seedChatModels() {
  await db.collection(INFERENCE_MODELS_COLLECTION).insertMany([
    inferenceDoc({
      id: "acme/alpha",
      name: "Alpha",
      providerSlug: "acme",
      pricing: { input1kTokens: 0.001, output1kTokens: 0.001, currency: "USD" },
      leaderboardScores: {
        mmluPro: 95,
        gpqa: 95,
        ifBench: 95,
        artificialAnalysisIntelligenceIndex: 95,
      },
    }),
    inferenceDoc({
      id: "acme/beta",
      name: "Beta",
      providerSlug: "acme",
      leaderboardScores: { mmluPro: 60, artificialAnalysisIntelligenceIndex: 60 },
    }),
  ]);
}

function service() {
  return new QuickCompareService(db, orgId);
}

/** Runs the queued jobs, then reads the match. */
async function waitForStatus(
  _svc: QuickCompareService,
  trialId: ObjectId,
  _target: string,
) {
  await runQueuedJobs(db);
  return db.collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION).findOne({ _id: trialId });
}

function queuedJobs() {
  return db.collection<JobDocument<QuickCompareJobPayload>>(JOB_QUEUE_COLLECTION).find().sort({ createdAt: 1 }).toArray();
}


async function seedPromptProject(id: ObjectId, createdBy: ObjectId, visibility: "org" | "private"): Promise<string> {
  await db.collection("projects").insertOne({
    _id: id,
    organizationId: orgId,
    teamId: null,
    name: `Project ${id.toString()}`,
    requirements: { taskType: "general" },
    visibility,
    createdBy,
    createdAt: new Date(),
    updatedAt: new Date(),
  });
  return id.toString();
}

describe("model trial async flow", () => {
  it("creates, syncs, and persists mock outputs", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();

    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        teamId: teamId.toString(),
        categoryId: "text-generation",
        prompt: "Explain gravity in one sentence.",
      },
      ctx,
    );
    expect(created.status).toBe("queued");
    expect(created.creditsCharged).toBe(2);
    expect(created.models).toHaveLength(2);

    const completed = await waitForStatus(svc, created._id, "completed");
    expect(completed?.status).toBe("completed");
    expect(completed?.outputs).toHaveLength(2);
    expect(completed?.outputs[0]?.text).toContain("acme/");
    expect(completed?.outputs[0]?.text).toContain("Explain gravity");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(98);
  });

  it("runs only the explicitly selected inference models", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();

    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        teamId: teamId.toString(),
        categoryId: "text-generation",
        prompt: "Explain gravity in one sentence.",
        inferenceIds: ["acme/alpha"],
      },
      ctx,
    );

    expect(created.models.map((model) => model.inferenceId)).toEqual(["acme/alpha"]);
    expect(created.creditsCharged).toBe(1);
    expect(created.models[0]?.rank).toBe(1);
  });

  it("stores the scenario a Quick Compare tests, null for General, and refuses unknown ones", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();
    const base = {
      projectId: projectId.toString(),
      teamId: teamId.toString(),
      categoryId: "text-generation",
      prompt: "Explain gravity in one sentence.",
      inferenceIds: ["acme/alpha"],
    };
    expect((await svc.createAndRun({ ...base, scenarioId: "DOC_QA" }, ctx)).scenarioId).toBe("DOC_QA");
    expect((await svc.createAndRun(base, ctx)).scenarioId).toBeNull();
    await expect(svc.createAndRun({ ...base, scenarioId: "NOPE" }, ctx)).rejects.toBeInstanceOf(
      BenchmarkScenarioNotFoundError,
    );
  });

  it("ignores compliance requirements a project saved before they were removed", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    await db.collection("projects").insertOne({
      _id: projectId,
      organizationId: orgId,
      teamId: null,
      name: "Clinic notes",
      requirements: { taskType: "general", compliance: { hipaa: true } },
      visibility: "org",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const svc = service();
    const base = {
      projectId: projectId.toString(),
      teamId: teamId.toString(),
      categoryId: "text-generation",
      prompt: "Summarise this visit.",
    };
    const run = await svc.createAndRun({ ...base, inferenceIds: ["acme/alpha", "acme/beta"] }, ctx);
    expect(run.models.map((model) => model.inferenceId)).toEqual(["acme/alpha", "acme/beta"]);
  });

  it("refuses models the org's creator or hosting provider list excludes, and skips them in top-N picks", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();
    const base = {
      projectId: projectId.toString(),
      teamId: teamId.toString(),
      categoryId: "text-generation",
      prompt: "Explain gravity in one sentence.",
    };
    const setAccess = (modelAccess: unknown) =>
      db.collection(ORGANIZATIONS_COLLECTION).updateOne({ _id: orgId }, { $set: { "settings.modelAccess": modelAccess } });

    await setAccess({ creators: { mode: "deny", ids: ["acme"] }, hosts: { mode: "deny", ids: [] } });
    await expect(svc.createAndRun({ ...base, inferenceIds: ["acme/alpha"] }, ctx)).rejects.toThrow(
      "Alpha (creator not allowed) isn't allowed by your organization's model access settings.",
    );
    await expect(svc.createAndRun({ ...base, topN: 2 }, ctx)).rejects.toThrow("allowed by your organization's model access");

    // A host list hides models with no endpoint data, and passes one served by an allowed host.
    await setAccess({ creators: { mode: "deny", ids: [] }, hosts: { mode: "allow", ids: ["amazon-bedrock"] } });
    await expect(svc.createAndRun({ ...base, inferenceIds: ["acme/alpha"] }, ctx)).rejects.toThrow(
      "Alpha (no allowed hosting provider)",
    );
    await db.collection(INFERENCE_MODELS_COLLECTION).updateOne(
      { id: "acme/alpha" },
      { $set: { openRouter: { endpoints: [{ providerName: "Amazon Bedrock", tag: "amazon-bedrock", pricing: { prompt: "0.000001", completion: "0.000002" } }] } } },
    );
    const topN = await svc.createAndRun({ ...base, topN: 2 }, ctx);
    expect(topN.models.map((model) => model.inferenceId)).toEqual(["acme/alpha"]);
  });

  it("starts an attached comparison with legacy Vision models and rejects a text-only rerun", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const ids = ["x-ai/grok-4.20", "x-ai/grok-4.20-multi-agent"];
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany(
      ids.map((id) => inferenceDoc({ id, name: id, capabilities: ["Chat", "Vision"] })),
    );
    const fileId = new ObjectId();
    await db.collection(DATASET_SOURCE_DOCUMENTS_COLLECTION).insertOne({
      _id: fileId,
      organizationId: orgId,
      purpose: "case_file",
      status: "uploaded",
      originalName: "sample.png",
      mimeType: "image/png",
    });
    // The worker reads the file from storage and sends it to each model as an image.
    const fileReads = vi.spyOn(CaseFileService.prototype, "read").mockResolvedValue({
      data: Buffer.from("png-bytes"),
      mimeType: "image/png",
      name: "sample.png",
    });
    const svc = service();
    try {
      const created = await svc.createAndRun({
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "Describe this image.",
        inferenceIds: ids,
        attachmentFileIds: [fileId.toString()],
      }, ctx);
      expect(created.attachments?.map((file) => file.fileId)).toEqual([fileId.toString()]);
      expect((await waitForStatus(svc, created._id, "completed"))?.outputs).toHaveLength(2);
      await expect(svc.rerun(created._id, {
        prompt: "Describe this image again.",
        inferenceIds: ["acme/alpha"],
      }, ctx)).rejects.toThrow("Alpha can't read images");
      expect(fileReads).toHaveBeenCalledTimes(1);
      const billing = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
      expect(billing?.creditBalance).toBe(98);

      // Removing the file lets a text-only model run; the finished run keeps the file it used.
      const textOnly = await svc.rerun(created._id, {
        prompt: "Describe a sunset.",
        inferenceIds: ["acme/alpha"],
        attachmentFileIds: null,
      }, ctx);
      expect(textOnly.attachments).toBeUndefined();
      expect(textOnly.runs?.at(-1)?.attachments?.[0]?.fileId).toBe(fileId.toString());
      await waitForStatus(svc, created._id, "completed");

      // Attaching again on a later rerun restores the file for the next run.
      const reattached = await svc.rerun(created._id, {
        prompt: "Describe this image.",
        inferenceIds: ids,
        attachmentFileIds: [fileId.toString()],
      }, ctx);
      expect(reattached.attachments?.[0]?.fileId).toBe(fileId.toString());
      expect(reattached.runs?.at(-1)?.attachments).toBeUndefined();
    } finally {
      fileReads.mockRestore();
    }
  });

  it("logs one job id and one run id per request, and only the comparison's id stays the same on a rerun", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();
    let id!: ObjectId;
    const start = () => svc.createAndRun(
      { projectId: projectId.toString(), categoryId: "text-generation", prompt: "Say hi", inferenceIds: ["acme/alpha", "acme/beta"] },
      ctx,
    ).then((match) => { id = match._id; });
    const again = () => svc.rerun(id, { prompt: "Say hi again" }, ctx);

    const idsOf = async (requestId: string, call: () => Promise<unknown>) => {
      const lines = (await captureLogs(async () => {
        await withRequestContext(call, requestId);
        await runQueuedJobs(db);
      })).filter((line) => line.requestId === requestId);
      const messages = lines.map((line) => line.msg);
      expect(messages).toEqual(expect.arrayContaining(["job queued", "Quick Compare queued", "Quick Compare complete"]));
      const values = (key: string) => [...new Set(lines.map((line) => line[key]).filter(Boolean))];
      const job = await db.collection<JobDocument>(JOB_QUEUE_COLLECTION).findOne({ requestId });
      const match = await db.collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION).findOne({ _id: id });
      expect(values("jobId")).toEqual([job!._id.toString()]);
      expect(values("runId")).toEqual([match!.currentRunId]);
      // The queue's line says all that the comparison's own line says, but for the step in the code.
      const { step: _step, time: _time, msg: _msg, ...own } = lines.find((line) => line.msg === "Quick Compare queued")!;
      expect(lines.find((line) => line.msg === "job queued")).toMatchObject(own);
      expect(values("comparisonId")).toEqual([id.toString()]);
      return match!.currentRunId;
    };

    expect(await idsOf("first", start)).not.toEqual(await idsOf("second", again));
  });

  it("refuses attachments past the system's count and total size limits, before charging", async () => {
    await seedOrgAndBilling(100);
    const ids = ["acme/eye-1", "acme/eye-2"];
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany(
      ids.map((id) => inferenceDoc({ id, name: id, capabilities: ["Chat", "Vision"] })),
    );
    await db.collection(SYSTEM_CONFIG_COLLECTION).insertMany([
      { key: "maxQuickCompareAttachments", value: 2, valueType: "number", scope: "global" },
      { key: "maxQuickCompareAttachmentsTotalMb", value: 1, valueType: "number", scope: "global" },
    ]);
    const files = [700_000, 400_000, 10].map((sizeBytes, index) => ({
      _id: new ObjectId(),
      organizationId: orgId,
      purpose: "case_file",
      status: "uploaded",
      originalName: `page-${index}.png`,
      mimeType: "image/png",
      sizeBytes,
    }));
    await db.collection(DATASET_SOURCE_DOCUMENTS_COLLECTION).insertMany(files);
    const svc = service();
    const base = { projectId: projectId.toString(), categoryId: "text-generation", prompt: "Read these.", inferenceIds: ids };

    await expect(
      svc.createAndRun({ ...base, attachmentFileIds: files.map((file) => file._id.toString()) }, ctx),
    ).rejects.toThrow("Attach up to 2 files. Remove 1 to continue.");
    await expect(
      svc.createAndRun({ ...base, attachmentFileIds: [files[0]._id.toString(), files[1]._id.toString()] }, ctx),
    ).rejects.toThrow("Attachments can add up to 1 MB; these come to 1.0 MB.");
    const billing = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(100);

    vi.spyOn(CaseFileService.prototype, "read").mockResolvedValue({
      data: Buffer.from("png-bytes"),
      mimeType: "image/png",
      name: "page.png",
    });
    const created = await svc.createAndRun(
      { ...base, attachmentFileIds: [files[0]._id.toString(), files[2]._id.toString(), files[0]._id.toString()] },
      ctx,
    );
    expect(created.attachments?.map((file) => file.name)).toEqual(["page-0.png", "page-2.png"]);
    expect(created.attachments?.[0]?.sizeBytes).toBe(700_000);
    vi.restoreAllMocks();
  });

  it("snapshots a named inline planning scenario as decision evidence", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();

    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        teamId: teamId.toString(),
        categoryId: "text-generation",
        prompt: "Plan this workload.",
        inferenceIds: ["acme/alpha"],
        inlineScenario: {
          name: "Launch traffic",
          scenario: {
            requestsPerPeriod: 25_000,
            requestPeriod: "month",
            inputTokensPerRequest: 800,
            outputTokensPerRequest: 200,
            daysPerMonth: 30,
          },
        },
      },
      ctx,
    );

    expect(created.planningScenario).toMatchObject({
      name: "Launch traffic",
      source: "inline",
      scenario: { requestsPerPeriod: 25_000 },
    });
  });

  it("refunds credits when the mock run fails", async () => {
    await seedOrgAndBilling(50);
    await seedChatModels();
    const svc = service();

    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "fail please",
        mockScenario: "fail-run",
      },
      ctx,
    );
    const failed = await waitForStatus(svc, created._id, "failed");
    expect(failed?.status).toBe("failed");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(50);
  });

  it("fails a match whose job is gone, and refunds", async () => {
    await seedOrgAndBilling(40);
    const trialId = new ObjectId();
    await db.collection(QUICK_COMPARES_COLLECTION).insertOne({
      _id: trialId,
      organizationId: orgId,
      teamId,
      projectId,
      createdBy: ctx.actorId,
      categoryId: "text-generation",
      prompt: "orphan",
      models: [
        {
          inferenceId: "acme/alpha",
          displayName: "Alpha",
          providerSlug: "acme",
          rank: 1,
          finalScore: 90,
        },
      ],
      outputs: [],
      status: "queued",
      progress: { completed: 0, total: 1 },
      creditsEstimated: 1,
      creditsCharged: 1,
      executionJobId: new ObjectId().toString(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
      organizationId: orgId,
      amount: -1,
      reason: "quick_compare",
      referenceId: trialId.toString(),
      createdAt: new Date(),
    });
    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne(
      { organizationId: orgId },
      { $inc: { creditBalance: -1 } },
    );

    const svc = service();
    const synced = await svc.reconcileWithJob(trialId);
    expect(synced.status).toBe("failed");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(40);
  });

  it("cancels an in-flight trial and refunds", async () => {
    await seedOrgAndBilling(30);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "slow cancel",
      },
      ctx,
    );
    const cancelled = await svc.cancelQuickCompare(created._id, ctx);
    expect(cancelled.status).toBe("cancelled");
    expect((await queuedJobs()).map((job) => job.status)).toEqual(["cancelled"]);

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(30);
  });

  it("rejects live runs for TTS and accepts text-to-image", async () => {
    await seedOrgAndBilling(20);
    const svc = service();
    await expect(
      svc.createAndRun(
        {
          projectId: projectId.toString(),
          categoryId: "text-to-speech",
          prompt: "say hello",
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(QuickCompareLiveCategoryUnsupportedError);
    await expect(
      svc.createAndRun(
        {
          projectId: projectId.toString(),
          categoryId: "text-to-image",
          prompt: "draw a cat",
        },
        ctx,
      ),
    ).rejects.not.toBeInstanceOf(QuickCompareLiveCategoryUnsupportedError);
  });

  it("returns 402-equivalent InsufficientCreditsError when broke", async () => {
    await seedOrgAndBilling(0);
    await seedChatModels();
    const svc = service();
    await expect(
      svc.createAndRun(
        {
          projectId: projectId.toString(),
          categoryId: "text-generation",
          prompt: "hello",
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(InsufficientCreditsError);
  });

  it("records a winner and appends a resolved model to the latest draft eval", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const catalogId = new ObjectId();
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      _id: catalogId,
      providerId: new ObjectId(),
      identifier: "alpha",
      displayName: "Alpha",
      capabilities: ["Chat"],
      contextWindow: 8192,
      pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
      leaderboardScores: {},
      deploymentOptions: [],
      compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
      status: "active",
      dataQuality: "complete",
      artificialAnalysis: { modelSlug: "alpha" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection(BENCHMARKS_COLLECTION).insertOne({
      organizationId: orgId,
      teamId,
      kind: "definition",
      name: "Draft eval",
      projectId,
      modelIds: [],
      shortlistedModelIds: [],
      status: "draft",
      createdBy: ctx.actorId,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "pick a winner",
      },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    const result = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/alpha" },
      ctx,
    );
    expect(result.shortlistStatus).toBe("appended");
    expect(result.winnerModelId).toBe(catalogId.toString());
    expect(result.benchmarkId).toBeTruthy();

    const evalDoc = await db
      .collection(BENCHMARKS_COLLECTION)
      .findOne({ _id: new ObjectId(result.benchmarkId!) });
    expect(evalDoc?.shortlistedModelIds).toContain(catalogId.toString());
  });

  it("keeps and drops finalists, refuses a model that didn't answer, and keeps them on a rerun", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      { projectId: projectId.toString(), categoryId: "text-generation", prompt: "pick finalists" },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    const keep = (inferenceId: string, finalist: boolean) => svc.setFinalist(created._id, { inferenceId, finalist }, ctx);

    await Promise.all([keep("acme/alpha", true), keep("acme/beta", true)]);
    expect((await keep("acme/alpha", true)).finalistInferenceIds?.toSorted()).toEqual(["acme/alpha", "acme/beta"]);
    await expect(keep("acme/unknown", true)).rejects.toThrow(/answered in this comparison/);
    expect((await keep("acme/beta", false)).finalistInferenceIds).toEqual(["acme/alpha"]);
    expect(await db.collection("auditLogs").countDocuments({ action: "quickcompare.finalist" })).toBe(4);

    await svc.rerun(created._id, { prompt: "again", inferenceIds: ["acme/beta"] }, ctx);
    await waitForStatus(svc, created._id, "completed");
    expect((await svc.setFinalist(created._id, { inferenceId: "acme/alpha", finalist: true }, ctx)).finalistInferenceIds).toEqual(["acme/alpha"]);
  });

  it("keeps must-haves on a rerun, changes them, and clears them", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const svc = service();
    const limits = { maxAvgLatencyMs: 2000, perRequestUsd: null };
    const created = await svc.createAndRun(
      { projectId: projectId.toString(), categoryId: "text-generation", prompt: "limits", mustHaves: limits },
      ctx,
    );
    expect(created.mustHaves).toEqual(limits);
    await waitForStatus(svc, created._id, "completed");
    expect((await svc.rerun(created._id, { prompt: "again" }, ctx)).mustHaves).toEqual(limits);
    await waitForStatus(svc, created._id, "completed");
    expect((await svc.setMustHaves(created._id, { maxAvgLatencyMs: null, perRequestUsd: 0.01 }, ctx)).mustHaves).toEqual({ maxAvgLatencyMs: null, perRequestUsd: 0.01 });
    expect((await svc.setMustHaves(created._id, { maxAvgLatencyMs: null, perRequestUsd: null }, ctx)).mustHaves).toBeUndefined();
    expect(await db.collection("auditLogs").countDocuments({ action: "quickcompare.must_haves" })).toBe(2);
  });

  it("records an unresolved winner without a catalog model", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "unresolved winner",
      },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    const result = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/alpha" },
      ctx,
    );
    expect(result.shortlistStatus).toBe("unresolved");
    expect(result.winnerModelId).toBeNull();
    expect(result.trial.winnerInferenceId).toBe("acme/alpha");
  });

  it("records winner_recorded when there is no draft benchmark", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const catalogId = new ObjectId();
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      _id: catalogId,
      providerId: new ObjectId(),
      identifier: "alpha",
      displayName: "Alpha",
      capabilities: ["Chat"],
      contextWindow: 8192,
      pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
      leaderboardScores: {},
      deploymentOptions: [],
      compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
      status: "active",
      dataQuality: "complete",
      artificialAnalysis: { modelSlug: "alpha" },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "no eval yet",
      },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    const result = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/alpha" },
      ctx,
    );
    expect(result.shortlistStatus).toBe("winner_recorded");
    expect(result.winnerModelId).toBe(catalogId.toString());
    expect(result.benchmarkId).toBeNull();
  });

  it("keeps credits on mixed success and rejects an errored winner", async () => {
    await seedOrgAndBilling(100);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "partial please",
        mockScenario: "partial-fail",
      },
      ctx,
    );
    const completed = await waitForStatus(svc, created._id, "completed");
    expect(completed?.status).toBe("completed");
    expect(completed?.outputs[0]?.text).toBeTruthy();
    expect(completed?.outputs[1]?.error).toBe("Mock model failure");
    expect(completed?.errorMessage).toBe("1 of 2 models failed");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(98);

    await expect(
      svc.setWinner(created._id, { name: "Support email", inferenceId: "acme/beta" }, ctx),
    ).rejects.toBeInstanceOf(QuickCompareInvalidStateError);

    const winner = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/alpha" },
      ctx,
    );
    expect(winner.trial.winnerInferenceId).toBe("acme/alpha");
    expect(winner.trial.choice?.name).toBe("Support email");
    expect(winner.trial.choice?.chosenBy?.toString()).toBe(ctx.actorId.toString());
    expect(winner.trial.choiceHistory).toBeUndefined();

    await expect(
      svc.setWinner(created._id, { name: "   ", inferenceId: "acme/alpha" }, ctx),
    ).rejects.toThrow(/^Name this choice/);

    const renamed = await svc.setWinner(
      created._id,
      { name: "Refund replies", note: "Warmer tone", inferenceId: "acme/alpha" },
      ctx,
    );
    expect(renamed.trial.choice).toMatchObject({ name: "Refund replies", note: "Warmer tone" });
    expect(renamed.trial.choiceHistory).toHaveLength(1);
    expect(renamed.trial.choiceHistory?.[0]).toMatchObject({ name: "Support email", inferenceId: "acme/alpha" });
  });

  it("records pairwise judgments for human and llm judge raters", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "compare outputs",
      },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");

    const withHuman = await svc.addJudgment(
      created._id,
      {
        leftInferenceId: "acme/alpha",
        rightInferenceId: "acme/beta",
        preference: "left",
        stars: { left: 5, right: 3 },
      },
      ctx,
    );
    expect(withHuman.judgments).toHaveLength(1);
    expect(withHuman.judgments?.[0]?.rater).toBe("user");
    expect(withHuman.judgments?.[0]?.preference).toBe("left");
    expect(withHuman.judgments?.[0]?.stars?.left).toBe(5);

    const changed = await svc.addJudgment(
      created._id,
      { leftInferenceId: "acme/beta", rightInferenceId: "acme/alpha", preference: "left" },
      ctx,
    );
    expect(changed.judgments).toHaveLength(1);
    expect(changed.judgments?.[0]).toMatchObject({ leftInferenceId: "acme/beta", preference: "left" });
    const colleague = await svc.addJudgment(
      created._id,
      { leftInferenceId: "acme/alpha", rightInferenceId: "acme/beta", preference: "left" },
      { ...ctx, actorId: new ObjectId() },
    );
    expect(colleague.judgments).toHaveLength(2);

    const withJudge = await svc.addJudgment(
      created._id,
      {
        leftInferenceId: "acme/alpha",
        rightInferenceId: "acme/beta",
        preference: "right",
        rater: "llm_judge",
      },
      ctx,
    );
    expect(withJudge.judgments).toHaveLength(3);
    expect(withJudge.judgments?.[2]?.rater).toBe("llm_judge");

    await expect(
      svc.addJudgment(
        created._id,
        {
          leftInferenceId: "acme/alpha",
          rightInferenceId: "acme/alpha",
          preference: "tie",
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(QuickCompareInvalidStateError);
  });

  it("lets an answer with only images be voted on and chosen", async () => {
    await seedOrgAndBilling(80);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      { projectId: projectId.toString(), categoryId: "text-generation", prompt: "a fox", inferenceIds: ["acme/alpha", "acme/beta"] },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    await db.collection<QuickCompareDocument>(QUICK_COMPARES_COLLECTION).updateOne({ _id: created._id }, {
      $set: {
        outputs: [
          { inferenceId: "acme/alpha", text: "", assets: [{ kind: "image", url: "/fox.png" }] },
          { inferenceId: "acme/beta", text: "" },
        ],
      },
    });

    const chosen = await svc.setWinner(created._id, { name: "Fox pictures", inferenceId: "acme/alpha" }, ctx);
    expect(chosen.trial.winnerInferenceId).toBe("acme/alpha");
    await expect(svc.setWinner(created._id, { name: "Nothing", inferenceId: "acme/beta" }, ctx))
      .rejects.toBeInstanceOf(QuickCompareInvalidStateError);
    await expect(svc.addJudgment(created._id, { leftInferenceId: "acme/alpha", rightInferenceId: "acme/beta", preference: "left" }, ctx))
      .rejects.toThrow(/acme\/beta/);
  });

  it("refunds when every model fails", async () => {
    await seedOrgAndBilling(50);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "all fail",
        mockScenario: "all-fail",
      },
      ctx,
    );
    const failed = await waitForStatus(svc, created._id, "failed");
    expect(failed?.status).toBe("failed");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(50);
  });

  it("does not create a match when the prompt template is unreadable", async () => {
    await seedOrgAndBilling(20);
    const prompts = new PromptTemplateService(db, orgId);
    const owner = new ObjectId();
    const secret = await prompts.create(
      { projectId: await seedPromptProject(new ObjectId(), owner, "private"), name: "Secret", body: "Explain gravity" },
      { userId: owner, canManageOrg: false, headers: new Headers() },
    );
    await expect(
      service().createAndRun(
        {
          projectId: projectId.toString(),
          categoryId: "text-generation",
          prompt: "Explain gravity",
          promptTemplateId: secret.id,
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
    expect(await db.collection(QUICK_COMPARES_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);
  });

  it("stores the edited flag without copying the prompt name", async () => {
    await seedOrgAndBilling(20);
    await seedChatModels();
    const prompts = new PromptTemplateService(db, orgId);
    const saved = await prompts.create(
      { projectId: await seedPromptProject(projectId, ctx.actorId, "private"), name: "Gravity", body: "Explain gravity in one sentence." },
      { userId: ctx.actorId, canManageOrg: false, headers: new Headers() },
    );
    const created = await service().createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        inferenceIds: ["acme/alpha"],
        prompt: "Explain gravity in one sentence. Extra.",
        promptTemplateId: saved.id,
      },
      ctx,
    );
    expect(created.promptTemplateEdited).toBe(true);
    expect(created.promptTemplateId?.toString()).toBe(saved.id);
    expect(JSON.stringify(created)).not.toContain("Gravity");
    expect(
      await prompts.provenanceLine(created.promptTemplateId!, true, {
        userId: new ObjectId(),
        canManageOrg: false,
      }),
    ).toBe("From a prompt you can't access");
  });

  it("reruns a match that failed for insufficient credits after a top-up", async () => {
    await seedOrgAndBilling(0);
    await seedChatModels();
    const svc = service();
    await expect(
      svc.createAndRun(
        {
          projectId: projectId.toString(),
          categoryId: "text-generation",
          prompt: "Summarize news about AI stocks today",
          inferenceIds: ["acme/alpha"],
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(InsufficientCreditsError);

    const failed = await db
      .collection(QUICK_COMPARES_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(failed?.status).toBe("failed");

    await db.collection(BILLING_ACCOUNTS_COLLECTION).updateOne(
      { organizationId: orgId },
      { $set: { creditBalance: 5 } },
    );

    const queued = await svc.rerun(
      failed!._id,
      { prompt: "Summarize news about AI stocks today" },
      ctx,
    );
    expect(queued.status).toBe("queued");
    expect(queued.errorMessage).toBeUndefined();
    expect(queued.outputs).toEqual([]);

    const completed = await waitForStatus(svc, failed!._id, "completed");
    expect(completed?.status).toBe("completed");
    expect(completed?.outputs[0]?.text).toContain("Summarize news about AI stocks today");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(4);
  });

  it("reruns a completed match in place, with or without a new prompt", async () => {
    await seedOrgAndBilling(10);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "Explain gravity in one sentence.",
        inferenceIds: ["acme/alpha", "acme/beta"],
      },
      ctx,
    );
    const completed = await waitForStatus(svc, created._id, "completed");
    expect(completed?.outputs).toHaveLength(2);
    await svc.setWinner(created._id, { name: "Support email", inferenceId: "acme/alpha" }, ctx);
    await svc.addJudgment(created._id, { leftInferenceId: "acme/alpha", rightInferenceId: "acme/beta", preference: "left" }, ctx);

    const refreshed = await svc.rerun(
      created._id,
      { prompt: "Explain gravity in one sentence." },
      ctx,
    );
    expect(refreshed.status).toBe("queued");
    expect(refreshed.prompt).toBe("Explain gravity in one sentence.");
    expect(refreshed.outputs).toEqual([]);
    expect(refreshed.judgments ?? []).toEqual([]);
    expect(refreshed.runs?.[0]?.judgments).toHaveLength(1);
    expect(refreshed.runs).toHaveLength(1);
    expect(refreshed.runs?.[0]?.models.map((model) => model.displayName)).toEqual([
      "Alpha",
      "Beta",
    ]);
    expect(refreshed.winnerInferenceId).toBe("acme/alpha");
    expect(refreshed.winnerRunId).toBe(refreshed.runs?.[0]?.id);
    const samePrompt = await waitForStatus(svc, created._id, "completed");
    expect(samePrompt?.winnerInferenceId).toBe("acme/alpha");
    expect(samePrompt?.winnerRunId).toBe(samePrompt?.runs?.[0]?.id);
    expect(samePrompt?.runs?.[0]?.outputs.find((row) => row.inferenceId === "acme/alpha")?.text).toContain(
      "Explain gravity in one sentence.",
    );
    expect(samePrompt?.outputs.find((row) => row.inferenceId === "acme/alpha")?.text).toContain(
      "Explain gravity in one sentence.",
    );

    const queued = await svc.rerun(
      created._id,
      { prompt: "Explain gravity in two sentences." },
      ctx,
    );
    expect(queued.status).toBe("queued");
    expect(queued.prompt).toBe("Explain gravity in two sentences.");
    expect(queued.outputs).toEqual([]);
    expect(queued.judgments ?? []).toEqual([]);
    expect(queued.runs).toHaveLength(2);
    expect(queued.winnerRunId).toBe(queued.runs?.[0]?.id);

    const again = await waitForStatus(svc, created._id, "completed");
    expect(again?.prompt).toBe("Explain gravity in two sentences.");
    expect(again?.winnerInferenceId).toBe("acme/alpha");
    expect(again?.winnerRunId).toBe(again?.runs?.[0]?.id);
    expect(again?.runs?.[0]?.outputs.find((row) => row.inferenceId === "acme/alpha")?.text).toContain(
      "Explain gravity in one sentence.",
    );
    expect(again?.outputs.find((row) => row.inferenceId === "acme/alpha")?.text).toContain(
      "Explain gravity in two sentences.",
    );
    const stored = await db.collection(QUICK_COMPARES_COLLECTION).find({ organizationId: orgId }).toArray();
    expect(stored).toHaveLength(1);

    const billingAfter = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billingAfter?.creditBalance).toBe(4);

    const fromLatest = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/beta", runId: again?.currentRunId },
      ctx,
    );
    expect(fromLatest.trial.winnerInferenceId).toBe("acme/beta");
    expect(fromLatest.trial.winnerRunId).toBe(again?.currentRunId);
    const fromFirst = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/alpha", runId: again?.runs?.[0]?.id },
      ctx,
    );
    expect(fromFirst.trial.winnerInferenceId).toBe("acme/alpha");
    expect(fromFirst.trial.winnerRunId).toBe(again?.runs?.[0]?.id);
  });

  it("reruns with a different model set and keeps every run available as a winner", async () => {
    await seedOrgAndBilling(10);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "Explain gravity in one sentence.",
        inferenceIds: ["acme/alpha", "acme/beta"],
      },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    await svc.setWinner(created._id, { name: "Support email", inferenceId: "acme/alpha" }, ctx);

    const queued = await svc.rerun(
      created._id,
      { prompt: "Explain gravity in one sentence.", inferenceIds: ["acme/beta"] },
      ctx,
    );
    expect(queued.models.map((model) => model.inferenceId)).toEqual(["acme/beta"]);
    expect(queued.runs?.[0]?.models.map((model) => model.inferenceId)).toEqual([
      "acme/alpha",
      "acme/beta",
    ]);
    expect(queued.winnerRunId).toBe(queued.runs?.[0]?.id);

    const completed = await waitForStatus(svc, created._id, "completed");
    expect(completed?.outputs).toHaveLength(1);
    expect(completed?.outputs[0]?.inferenceId).toBe("acme/beta");

    const firstRunWinner = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/alpha", runId: completed?.runs?.[0]?.id },
      ctx,
    );
    expect(firstRunWinner.trial.winnerInferenceId).toBe("acme/alpha");
    expect(firstRunWinner.trial.winnerRunId).toBe(completed?.runs?.[0]?.id);

    await expect(
      svc.setWinner(created._id, { name: "Support email", inferenceId: "acme/alpha", runId: completed?.currentRunId }, ctx),
    ).rejects.toBeInstanceOf(QuickCompareInvalidStateError);

    const latestWinner = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/beta", runId: completed?.currentRunId },
      ctx,
    );
    expect(latestWinner.trial.winnerRunId).toBe(completed?.currentRunId);

    const again = await svc.rerun(
      created._id,
      { prompt: "Name one planet.", inferenceIds: ["acme/alpha"] },
      ctx,
    );
    expect(again.status).toBe("queued");
    const duringRun = await svc.setWinner(
      created._id,
      { name: "Support email", inferenceId: "acme/beta", runId: again.runs?.[1]?.id },
      ctx,
    );
    expect(duringRun.trial.winnerInferenceId).toBe("acme/beta");
    expect(duringRun.trial.winnerRunId).toBe(again.runs?.[1]?.id);
    expect(duringRun.trial.status).toBe("queued");
  });

  it("keeps a completed match when a rerun cannot be paid for", async () => {
    await seedOrgAndBilling(2);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "Explain gravity in one sentence.",
        inferenceIds: ["acme/alpha", "acme/beta"],
      },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");

    await expect(
      svc.rerun(created._id, { prompt: "A different prompt" }, ctx),
    ).rejects.toBeInstanceOf(InsufficientCreditsError);

    const kept = await db.collection(QUICK_COMPARES_COLLECTION).findOne({ _id: created._id });
    expect(kept?.status).toBe("completed");
    expect(kept?.prompt).toBe("Explain gravity in one sentence.");
    expect(kept?.outputs).toHaveLength(2);
  });

  it("refunds a second failed rerun after the first charge was already refunded", async () => {
    await seedOrgAndBilling(20);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      {
        projectId: projectId.toString(),
        categoryId: "text-generation",
        prompt: "fail please",
        inferenceIds: ["acme/alpha"],
        mockScenario: "fail-run",
      },
      ctx,
    );
    const failed = await waitForStatus(svc, created._id, "failed");
    expect(failed?.status).toBe("failed");

    const rerun = await svc.rerun(
      created._id,
      { prompt: "fail please", mockScenario: "fail-run" },
      ctx,
    );
    expect(rerun.status).toBe("queued");
    const failedAgain = await waitForStatus(svc, created._id, "failed");
    expect(failedAgain?.status).toBe("failed");

    const billing = await db
      .collection(BILLING_ACCOUNTS_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(billing?.creditBalance).toBe(20);
  });
});

describe("Quick Compare run updates", () => {
  async function insertRunning(patch: Record<string, unknown> = {}): Promise<ObjectId> {
    const trialId = new ObjectId();
    await db.collection(QUICK_COMPARES_COLLECTION).insertOne({
      _id: trialId,
      organizationId: orgId,
      teamId,
      projectId,
      createdBy: ctx.actorId,
      categoryId: "text-generation",
      prompt: "How long do refunds take?",
      models: [
        { inferenceId: "acme/alpha", displayName: "Alpha", providerSlug: "acme", rank: 1, finalScore: 90 },
        { inferenceId: "acme/beta", displayName: "Beta", providerSlug: "acme", rank: 2, finalScore: 80 },
      ],
      outputs: [],
      status: "running",
      progress: { completed: 0, total: 2 },
      creditsEstimated: 2,
      creditsCharged: 2,
      currentRunId: "run-2",
      runs: [{ id: "run-1", prompt: "old", models: [], outputs: [], createdAt: new Date() }],
      createdAt: new Date(),
      updatedAt: new Date(),
      ...patch,
    });
    return trialId;
  }

  it("stores a completed run's outputs", async () => {
    await seedOrgAndBilling(10);
    const trialId = await insertRunning();
    const svc = service();

    const outcome = await svc.recordRunUpdate(trialId, "run-2", {
      status: "completed",
      progress: 1,
      outputs: [
        { inferenceId: "acme/alpha", text: "14 days", latencyMs: 900 },
        { inferenceId: "acme/beta", error: "Request timed out" },
      ],
    });

    expect(outcome).toBe("ok");
    const stored = await svc.getQuickCompare(trialId, ctx);
    expect(stored.status).toBe("completed");
    expect(stored.progress).toEqual({ completed: 2, total: 2 });
    expect(stored.outputs.map((row) => [row.inferenceId, row.text ?? null, row.error ?? null])).toEqual([
      ["acme/alpha", "14 days", null],
      ["acme/beta", null, "Request timed out"],
    ]);
  });

  it("drops an update from an earlier run and records progress for the current one", async () => {
    await seedOrgAndBilling(10);
    const trialId = await insertRunning();
    const svc = service();
    const late = { status: "completed" as const, outputs: [{ inferenceId: "acme/alpha", text: "old" }] };

    expect(await svc.recordRunUpdate(trialId, "run-1", late)).toBe("stale");
    const untouched = await db.collection(QUICK_COMPARES_COLLECTION).findOne({ _id: trialId });
    expect(untouched?.status).toBe("running");
    expect(untouched?.outputs).toEqual([]);

    expect(await svc.recordRunUpdate(trialId, "run-2", { status: "running", progress: 0.5 })).toBe("ok");
    const progressed = await db.collection(QUICK_COMPARES_COLLECTION).findOne({ _id: trialId });
    expect(progressed?.progress).toEqual({ completed: 1, total: 2 });
    expect(await svc.recordRunUpdate(new ObjectId(), "run-2", late)).toBe("not_found");
  });

  it("serves a recently updated match as is and fails an overdue one whose job is gone", async () => {
    await seedOrgAndBilling(10);
    const fresh = await insertRunning();
    const overdue = await insertRunning({ updatedAt: new Date(Date.now() - 31_000) });
    const svc = service();

    expect((await svc.getQuickCompare(fresh, ctx)).status).toBe("running");
    expect((await svc.getQuickCompare(overdue, ctx)).status).toBe("failed");
  });

  it("queues each run with its run id, a rerun's new one included", async () => {
    await seedOrgAndBilling(10);
    await seedChatModels();
    const svc = service();
    const created = await svc.createAndRun(
      { projectId: projectId.toString(), categoryId: "text-generation", prompt: "Explain gravity." },
      ctx,
    );
    await waitForStatus(svc, created._id, "completed");
    const rerun = await svc.rerun(created._id, { prompt: "Explain gravity." }, ctx);

    const jobs = await queuedJobs();
    expect(jobs.map((job) => job.payload.runId)).toEqual([created.currentRunId, rerun.currentRunId]);
    expect(jobs.map((job) => job.status)).toEqual(["completed", "queued"]);
    expect(rerun.executionJobId).toBe(jobs[1]!._id.toHexString());
    expect(rerun.currentRunId).not.toBe(created.currentRunId);
    expect(rerun.runs?.[0]?.id).toBe(created.currentRunId);
  });
});
