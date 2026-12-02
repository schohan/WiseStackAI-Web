import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ObjectId, type Db } from "mongodb";
import { setupTestDb, teardownTestDb, clearTestDb } from "../../helpers/mongodb.js";
import { QuickCompareBackendError } from "../../../lib/modules/quick-compare-backend-client/quick-compare-backend.schema.js";
import type { QuickCompareBackendClient } from "../../../lib/modules/quick-compare-backend-client/quick-compare-backend.client.js";
import type { QuickCompareSubmitPayload } from "../../../lib/modules/quick-compare-backend-client/quick-compare-backend.schema.js";
import {
  InsufficientCreditsError,
  QuickPromptService,
} from "../../../lib/modules/quick-prompt/quick-prompt.service.js";
import { QuickPromptInvalidStateError } from "../../../lib/modules/quick-prompt/quick-prompt.schema.js";
import { QUICK_PROMPTS_COLLECTION } from "../../../lib/modules/quick-prompt/quick-prompt.schema.js";
import { PromptTemplateService } from "../../../lib/modules/prompts/prompt.service.js";
import { PromptNotFoundError } from "../../../lib/modules/prompts/prompt.schema.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
  TIER_LIMITS,
} from "../../../lib/features/billing/workflows/accounts/billing.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../lib/modules/organization/organization.schema.js";
import { INFERENCE_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/inference-model.schema.js";

let db: Db;
let orgId: ObjectId;
const actorId = new ObjectId();
const ctx = { headers: new Headers(), actorId };

class FakeBackend {
  submitError: Error | null = null;
  status: "queued" | "running" | "completed" | "failed" | "cancelled" = "queued";
  text = "Laguna says hello";
  assets?: Array<{
    kind: "image" | "audio" | "video";
    url: string;
    mime_type?: string;
    alt?: string;
    poster_url?: string;
  }>;
  submitted: QuickCompareSubmitPayload[] = [];

  async submitJob(payload: QuickCompareSubmitPayload) {
    this.submitted.push(payload);
    if (this.submitError) throw this.submitError;
    return { job_id: payload.job_id, status: "queued" as const };
  }

  async getStatus(jobId: string) {
    return {
      job_id: jobId,
      status: this.status,
      progress: this.status === "completed" ? 1 : 0,
      error_message: this.status === "failed" ? "provider error" : undefined,
    };
  }

  async getResults(jobId: string) {
    return {
      job_id: jobId,
      status: "completed" as const,
      outputs: [
        {
          inference_id: "poolside/laguna-s-2.1:free",
          text: this.text,
          ...(this.assets ? { assets: this.assets } : {}),
          latency_ms: 42,
          token_count: 14,
          usage: {
            prompt_tokens: 6,
            completion_tokens: 8,
            total_tokens: 14,
            cached_tokens: 2,
            reasoning_tokens: 1,
            cost_usd: 0.00002,
            finish_reason: "stop",
            generation_id: "gen-1",
            model: "poolside/laguna-s-2.1:free",
            provider: "Poolside",
          },
        },
      ],
    };
  }

  async cancelJob(jobId: string) {
    return { job_id: jobId, cancelled: true };
  }
}

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  orgId = new ObjectId();
});

async function seedOrg(creditBalance: number) {
  await db.collection(ORGANIZATIONS_COLLECTION).insertOne({
    _id: orgId,
    name: "Prompt Org",
    slug: "prompt-org",
    ownerId: actorId,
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

async function seedModel(status = "active") {
  await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
    _id: new ObjectId(),
    id: "poolside/laguna-s-2.1:free",
    name: "Laguna S 2.1",
    status,
  });
}

function service(backend: FakeBackend) {
  return new QuickPromptService(db, orgId, {
    backendClient: backend as unknown as QuickCompareBackendClient,
  });
}

async function balance(): Promise<number> {
  const account = await db.collection(BILLING_ACCOUNTS_COLLECTION).findOne({ organizationId: orgId });
  return (account?.creditBalance as number | undefined) ?? 0;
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

describe("QuickPromptService", () => {
  it("charges one credit and submits the viewed model", async () => {
    await seedOrg(5);
    await seedModel();
    const backend = new FakeBackend();

    const run = await service(backend).createAndRun(
      { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
      ctx,
    );

    expect(run.status).toBe("queued");
    expect(run.creditsCharged).toBe(1);
    expect(await balance()).toBe(4);
    expect(backend.submitted).toHaveLength(1);
    expect(backend.submitted[0]?.models).toEqual([
      {
        inference_id: "poolside/laguna-s-2.1:free",
        display_name: "Laguna S 2.1",
        provider_slug: "poolside",
      },
    ]);
    expect(backend.submitted[0]?.metadata).toEqual({ source: "quick_prompt" });

    const charges = await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({
      organizationId: orgId,
      reason: "quick_prompt",
    }).toArray();
    expect(charges).toHaveLength(1);
    expect(charges[0]?.amount).toBe(-1);
  });

  it("stores the model output when the run completes", async () => {
    await seedOrg(3);
    await seedModel();
    const backend = new FakeBackend();
    const svc = service(backend);
    const created = await svc.createAndRun(
      { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
      ctx,
    );
    backend.status = "completed";

    const done = await svc.get(created._id);
    expect(done.status).toBe("completed");
    expect(done.output?.text).toBe("Laguna says hello");
    expect(done.output?.usage).toMatchObject({
      promptTokens: 6,
      completionTokens: 8,
      totalTokens: 14,
      cachedTokens: 2,
      reasoningTokens: 1,
      costUsd: 0.00002,
      finishReason: "stop",
      generationId: "gen-1",
      provider: "Poolside",
    });
    expect(await balance()).toBe(2);
  });

  it("rejects the run and keeps the balance when credits are insufficient", async () => {
    await seedOrg(0);
    await seedModel();
    const backend = new FakeBackend();

    await expect(
      service(backend).createAndRun(
        { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
        ctx,
      ),
    ).rejects.toBeInstanceOf(InsufficientCreditsError);

    expect(backend.submitted).toHaveLength(0);
    expect(await balance()).toBe(0);
    const failed = await db.collection(QUICK_PROMPTS_COLLECTION).findOne({ organizationId: orgId });
    expect(failed?.status).toBe("failed");
  });

  it("refunds the credit when the execution service rejects the job", async () => {
    await seedOrg(4);
    await seedModel();
    const backend = new FakeBackend();
    backend.submitError = new QuickCompareBackendError("backend down", 503);

    await expect(
      service(backend).createAndRun(
        { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
        ctx,
      ),
    ).rejects.toBeInstanceOf(QuickCompareBackendError);

    expect(await balance()).toBe(4);
    const refunds = await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).find({
      organizationId: orgId,
      reason: "refund",
    }).toArray();
    expect(refunds).toHaveLength(1);
  });

  it("refunds the credit when the run fails after it was queued", async () => {
    await seedOrg(4);
    await seedModel();
    const backend = new FakeBackend();
    const svc = service(backend);
    const created = await svc.createAndRun(
      { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
      ctx,
    );
    backend.status = "failed";

    const failed = await svc.get(created._id);
    expect(failed.status).toBe("failed");
    expect(await balance()).toBe(4);
  });

  it("reports the credit cost against the organization balance", async () => {
    await seedOrg(7);
    const estimate = await service(new FakeBackend()).estimate();
    expect(estimate).toEqual({
      creditsEstimated: 1,
      balance: 7,
      sufficient: true,
    });
  });

  it("rejects an unknown or retired model before charging", async () => {
    await seedOrg(4);
    const backend = new FakeBackend();
    await expect(
      service(backend).createAndRun(
        { inferenceId: "missing/model", prompt: "Say hello" },
        ctx,
      ),
    ).rejects.toBeInstanceOf(QuickPromptInvalidStateError);
    expect(await balance()).toBe(4);

    await seedModel("deprecated");
    await expect(
      service(backend).createAndRun(
        { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
        ctx,
      ),
    ).rejects.toThrow(/deprecated/);
    expect(backend.submitted).toHaveLength(0);
    expect(await balance()).toBe(4);
  });

  it("stores no provenance when the template id is omitted", async () => {
    await seedOrg(3);
    await seedModel();
    const run = await service(new FakeBackend()).createAndRun(
      { inferenceId: "poolside/laguna-s-2.1:free", prompt: "Say hello" },
      ctx,
    );
    expect(run.promptTemplateId).toBeUndefined();
    expect(run.promptTemplateEdited).toBeUndefined();
  });

  it("rejects an unreadable template before creating the run", async () => {
    await seedOrg(3);
    await seedModel();
    const prompts = new PromptTemplateService(db, orgId);
    const owner = new ObjectId();
    const secret = await prompts.create(
      { projectId: await seedPromptProject(new ObjectId(), owner, "private"), name: "Secret", body: "Say hello" },
      { userId: owner, canManageOrg: false, headers: new Headers() },
    );
    const backend = new FakeBackend();
    await expect(
      service(backend).createAndRun(
        {
          inferenceId: "poolside/laguna-s-2.1:free",
          prompt: "Say hello",
          promptTemplateId: secret.id,
        },
        ctx,
      ),
    ).rejects.toBeInstanceOf(PromptNotFoundError);
    expect(backend.submitted).toHaveLength(0);
    expect(await db.collection(QUICK_PROMPTS_COLLECTION).countDocuments({ organizationId: orgId })).toBe(0);
  });

  it("stores whether the submitted text still matches the template", async () => {
    await seedOrg(4);
    await seedModel();
    const prompts = new PromptTemplateService(db, orgId);
    const actor = { userId: ctx.actorId, canManageOrg: false, headers: new Headers() };
    const saved = await prompts.create(
      { projectId: await seedPromptProject(new ObjectId(), ctx.actorId, "private"), name: "Greeting", body: "Say hello" },
      actor,
    );
    const same = await service(new FakeBackend()).createAndRun(
      {
        inferenceId: "poolside/laguna-s-2.1:free",
        prompt: "Say hello",
        promptTemplateId: saved.id,
      },
      ctx,
    );
    expect(same.promptTemplateEdited).toBe(false);

    await prompts.update(
      new ObjectId(saved.id),
      { name: "Greeting", body: "A later edit" },
      actor,
    );
    const stored = await db.collection(QUICK_PROMPTS_COLLECTION).findOne({ _id: same._id });
    expect(stored?.promptTemplateEdited).toBe(false);
    expect(await prompts.provenanceLine(new ObjectId(saved.id), false, actor)).toBe("From Greeting");

    const changed = await service(new FakeBackend()).createAndRun(
      {
        inferenceId: "poolside/laguna-s-2.1:free",
        prompt: "Say hello, but edited",
        promptTemplateId: saved.id,
      },
      ctx,
    );
    expect(changed.promptTemplateEdited).toBe(true);
    expect(await prompts.provenanceLine(new ObjectId(saved.id), false, { userId: new ObjectId(), canManageOrg: false })).toBe(
      "From a prompt you can't access",
    );
  });

  it("sends video output kinds and stores the generated clip", async () => {
    await seedOrg(4);
    await db.collection(INFERENCE_MODELS_COLLECTION).insertOne({
      _id: new ObjectId(),
      id: "bytedance/seedance-2.0-fast",
      name: "Seedance 2.0 Fast",
      status: "active",
      architecture: {
        input_modalities: ["text", "image"],
        output_modalities: ["video"],
      },
    });
    const backend = new FakeBackend();
    backend.assets = [
      {
        kind: "video",
        url: "data:video/mp4;base64,AAAA",
        mime_type: "video/mp4",
        alt: "A fox in the snow",
        poster_url: "data:image/svg+xml,abc",
      },
    ];
    const svc = service(backend);
    const created = await svc.createAndRun(
      { inferenceId: "bytedance/seedance-2.0-fast", prompt: "A fox in the snow" },
      ctx,
    );
    expect(backend.submitted[0]?.models[0]?.output_modalities).toEqual(["video"]);

    backend.status = "completed";
    const done = await svc.get(created._id);
    expect(done.output?.assets).toEqual([
      {
        kind: "video",
        url: "data:video/mp4;base64,AAAA",
        mimeType: "video/mp4",
        alt: "A fox in the snow",
        posterUrl: "data:image/svg+xml,abc",
      },
    ]);
  });
});
