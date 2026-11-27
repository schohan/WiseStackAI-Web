import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../../../../test/helpers/mongodb.js";
import {
  BILLING_ACCOUNTS_COLLECTION,
  CREDIT_USAGE_RECORDS_COLLECTION,
} from "../../../billing/workflows/accounts/billing.schema.js";
import { BillingRepository } from "../../../billing/workflows/accounts/billing.repository.js";
import { TEAMS_COLLECTION } from "../../../../modules/teams/team.schema.js";
import { PROJECTS_COLLECTION } from "../../../../modules/project/project.schema.js";
import { ORGANIZATIONS_COLLECTION } from "../../../../modules/organization/organization.schema.js";
import { EVALUATIONS_COLLECTION } from "../../../evaluations/workflows/runs/evaluation.schema.js";
import { MODEL_MATCHERS_COLLECTION } from "../../../model-matcher/workflows/matcher/model-matcher.schema.js";
import { STAGED_MODELS_COLLECTION } from "../../../model-registry/workflows/catalog/model-registry.schema.js";
import { CreditSpendService } from "./credit-spend.service.js";
import { backfillCreditSpend } from "./credit-spend-backfill.js";
import { buildEqualModelLines } from "./credit-spend-lines.js";

let db: Db;
const testDbRef = { current: null as Db | null };
let testOrgId: ObjectId;
const gate = {
  permission: null as Response | null,
  superadmin: null as Response | null,
};

vi.mock("../../../../db-config", () => ({
  getMongoDb: () => {
    if (!testDbRef.current) throw new Error("Test db not set");
    return testDbRef.current;
  },
}));

vi.mock("../../../../middleware", () => ({
  requireAuth: () => ({ user: { id: "6567a1b2c3d4e5f607182930" }, session: {} }),
  resolveTenantContext: async () => testOrgId,
  requirePermission: async () => gate.permission ?? undefined,
  requireSuperadmin: async () => gate.superadmin ?? undefined,
}));

beforeAll(async () => {
  db = await setupTestDb();
  testDbRef.current = db;
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
  testOrgId = new ObjectId();
  gate.permission = null;
  gate.superadmin = null;
});

describe("CreditSpendService", () => {
  it("ranks teams and projects and nets a refund to zero", async () => {
    const teamA = new ObjectId();
    const teamB = new ObjectId();
    const projectA = new ObjectId();
    const now = new Date("2026-06-15T12:00:00Z");
    await db.collection(TEAMS_COLLECTION).insertMany([
      { _id: teamA, organizationId: testOrgId, name: "Platform" },
      { _id: teamB, organizationId: testOrgId, name: "Research" },
    ]);
    await db.collection(PROJECTS_COLLECTION).insertOne({
      _id: projectA,
      organizationId: testOrgId,
      teamId: teamA,
      name: "Launch",
    });
    const evalId = new ObjectId();
    const models = buildEqualModelLines(-9, [
      {
        modelId: "model-a",
        displayName: "Alpha",
        providerSlug: "openai",
        unitCredits: 1,
        sampleCount: 3,
        input1kTokens: 0.01,
        output1kTokens: 0.03,
        currency: "USD",
        rateSource: "charge_time",
      },
      {
        modelId: "model-a",
        displayName: "Alpha",
        providerSlug: "openai",
        unitCredits: 1,
        sampleCount: 3,
        input1kTokens: 0.05,
        output1kTokens: 0.08,
        currency: "USD",
        rateSource: "charge_time",
      },
    ]);
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        organizationId: testOrgId,
        amount: -9,
        reason: "evaluation_run",
        activityId: evalId.toString(),
        evaluationId: evalId,
        teamId: teamA,
        projectId: projectA,
        models,
        createdAt: now,
      },
      {
        organizationId: testOrgId,
        amount: 9,
        reason: "refund",
        spendReason: "evaluation_run",
        activityId: evalId.toString(),
        evaluationId: evalId,
        teamId: teamA,
        projectId: projectA,
        models: models.map((line) => ({ ...line, credits: -line.credits })),
        createdAt: new Date("2026-06-15T13:00:00Z"),
      },
      {
        organizationId: testOrgId,
        amount: -4,
        reason: "model_matcher",
        activityId: "match-1",
        teamId: teamB,
        projectId: null,
        createdAt: new Date("2026-06-16T12:00:00Z"),
      },
      {
        organizationId: testOrgId,
        amount: 100,
        reason: "top_up",
        createdAt: new Date("2026-06-10T12:00:00Z"),
      },
      {
        organizationId: testOrgId,
        amount: -2,
        reason: "evaluation_run",
        activityId: "old-eval",
        teamId: teamA,
        createdAt: new Date("2026-05-20T12:00:00Z"),
      },
    ]);

    const summary = await new CreditSpendService(db, testOrgId).summarize({
      from: new Date("2026-06-01T00:00:00Z"),
      to: new Date("2026-06-30T23:59:59Z"),
    });

    expect(summary.totalSpent).toBe(4);
    expect(summary.previousTotalSpent).toBe(2);
    expect(summary.totalAdded).toBe(100);
    expect(summary.byTeam[0]).toMatchObject({ id: teamB.toString(), name: "Research", credits: 4 });
    expect(summary.byProject.find((row) => row.name === "Launch")).toBeUndefined();
    expect(summary.byReason.find((row) => row.reason === "model_matcher")?.credits).toBe(4);
    expect(summary.byReason.find((row) => row.reason === "evaluation_run")).toBeUndefined();
    expect(summary.byModel).toHaveLength(0);
    expect(summary.topRuns[0]?.activityId).toBe("match-1");
  });

  it("keeps two rates for the same model on separate rows", async () => {
    const createdAt = new Date("2026-06-02T00:00:00Z");
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        organizationId: testOrgId,
        amount: -2,
        reason: "evaluation_run",
        activityId: "run-1",
        models: [
          {
            modelId: "same",
            displayName: "Alpha",
            credits: -2,
            unitCredits: 1,
            input1kTokens: 0.01,
            output1kTokens: 0.02,
            currency: "USD",
            rateSource: "charge_time",
          },
        ],
        createdAt,
      },
      {
        organizationId: testOrgId,
        amount: -3,
        reason: "evaluation_run",
        activityId: "run-2",
        models: [
          {
            modelId: "same",
            displayName: "Alpha",
            credits: -3,
            unitCredits: 1,
            input1kTokens: 0.04,
            output1kTokens: 0.05,
            currency: "USD",
            rateSource: "charge_time",
          },
        ],
        createdAt,
      },
    ]);
    const summary = await new CreditSpendService(db, testOrgId).summarize({
      from: new Date("2026-06-01T00:00:00Z"),
      to: new Date("2026-06-30T00:00:00Z"),
    });
    expect(summary.byModel).toHaveLength(2);
    expect(summary.byModel.map((row) => row.credits).sort((a, b) => a - b)).toEqual([2, 3]);
    expect(summary.byModel.map((row) => row.input1kTokens).sort()).toEqual([0.01, 0.04]);
  });

  it("stores attribution on a charge", async () => {
    await db.collection(BILLING_ACCOUNTS_COLLECTION).insertOne({
      organizationId: testOrgId,
      plan: "starter",
      limits: {},
      usage: {},
      creditBalance: 20,
      status: "active",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    const teamId = new ObjectId();
    const repo = new BillingRepository(db, testOrgId);
    await repo.deductCredits(6, "quick_prompt", {
      referenceId: "prompt-1",
      attribution: {
        activityId: "prompt-1",
        teamId,
        projectId: null,
        workspaceId: null,
        models: buildEqualModelLines(-6, [
          {
            inferenceId: "openai/gpt",
            displayName: "GPT",
            unitCredits: 1,
            sampleCount: 1,
            input1kTokens: 0.1,
            output1kTokens: 0.2,
            currency: "USD",
            rateSource: "charge_time",
          },
        ]),
      },
    });
    const [row] = await repo.getUsageHistory({ reason: "quick_prompt" });
    expect(row?.amount).toBe(-6);
    expect(row?.teamId).toEqual(teamId);
    expect(row?.models?.reduce((sum, line) => sum + line.credits, 0)).toBeCloseTo(-6, 6);
    expect(row?.models?.[0]?.input1kTokens).toBe(0.1);
  });

  it("ranks organizations by net spend", async () => {
    const other = new ObjectId();
    await db.collection(ORGANIZATIONS_COLLECTION).insertMany([
      { _id: testOrgId, name: "Acme" },
      { _id: other, name: "Beta" },
    ]);
    const createdAt = new Date();
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      { organizationId: testOrgId, amount: -30, reason: "evaluation_run", createdAt },
      { organizationId: testOrgId, amount: 10, reason: "refund", spendReason: "evaluation_run", createdAt },
      { organizationId: other, amount: -5, reason: "quick_prompt", createdAt },
      { organizationId: other, amount: 100, reason: "top_up", createdAt },
    ]);
    const ranked = await CreditSpendService.rankOrganizations(db, {
      from: new Date(Date.now() - 86_400_000),
      to: new Date(Date.now() + 86_400_000),
    });
    expect(ranked[0]).toMatchObject({ organizationId: testOrgId.toString(), name: "Acme", creditsSpent: 20 });
    expect(ranked[1]).toMatchObject({ organizationId: other.toString(), name: "Beta", creditsSpent: 5 });
  });

  it("groups spend by the member who started the execution", async () => {
    const ada = new ObjectId();
    const grace = new ObjectId();
    const now = new Date();
    await db.collection("users").insertMany([
      { _id: ada, name: "Ada", email: "ada@example.com" },
      { _id: grace, name: "", email: "grace@example.com" },
    ]);
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        organizationId: testOrgId,
        amount: -4,
        reason: "evaluation_run",
        activityId: "eval-ada",
        createdBy: ada,
        createdAt: now,
      },
      {
        organizationId: testOrgId,
        amount: -1,
        reason: "model_matcher",
        activityId: "match-grace",
        createdBy: grace,
        createdAt: now,
      },
      {
        organizationId: testOrgId,
        amount: -2,
        reason: "quick_prompt",
        activityId: "prompt-none",
        createdAt: now,
      },
    ]);
    const summary = await new CreditSpendService(db, testOrgId).summarize({
      from: new Date(now.getTime() - 86_400_000),
      to: new Date(now.getTime() + 86_400_000),
    });
    expect(summary.byMember).toEqual([
      { id: ada.toString(), name: "Ada", credits: 4, runCount: 1 },
      { id: null, name: "Unassigned", credits: 2, runCount: 1 },
      { id: grace.toString(), name: "grace@example.com", credits: 1, runCount: 1 },
    ]);
  });

  it("pages executions and keeps the next page older", async () => {
    const actor = new ObjectId();
    const older = new Date("2026-06-01T00:00:00Z");
    const newer = new Date("2026-06-02T00:00:00Z");
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        organizationId: testOrgId,
        amount: -3,
        reason: "evaluation_run",
        activityId: "older-run",
        createdBy: actor,
        createdAt: older,
      },
      {
        organizationId: testOrgId,
        amount: -8,
        reason: "model_matcher",
        activityId: "newer-run",
        createdBy: actor,
        createdAt: newer,
      },
      {
        organizationId: testOrgId,
        amount: 20,
        reason: "top_up",
        createdBy: actor,
        createdAt: newer,
      },
    ]);
    const service = new CreditSpendService(db, testOrgId);
    const range = { from: new Date("2026-05-01T00:00:00Z"), to: new Date("2026-06-30T00:00:00Z") };
    const first = await service.listExecutions({ ...range, createdBy: actor, limit: 1 });
    expect(first.executions).toHaveLength(1);
    expect(first.executions[0]?.activityId).toBe("newer-run");
    expect(first.executions[0]?.credits).toBe(8);
    expect(first.nextCursor).toBeTruthy();
    const second = await service.listExecutions({
      ...range,
      createdBy: actor,
      limit: 1,
      cursor: first.nextCursor ?? undefined,
    });
    expect(second.executions[0]?.activityId).toBe("older-run");
    expect(second.nextCursor).toBeNull();
  });
});

describe("credit spend backfill", () => {
  it("fills eval and model-match scope once and marks rates as backfill", async () => {
    const evaluationId = new ObjectId();
    const teamId = new ObjectId();
    const presetId = new ObjectId();
    const modelId = new ObjectId();
    const matcherId = new ObjectId();
    const chargeId = new ObjectId();
    await db.collection(STAGED_MODELS_COLLECTION).insertOne({
      _id: modelId,
      providerId: new ObjectId(),
      displayName: "Alpha",
      pricing: { input1kTokens: 1.5, output1kTokens: 2.5, currency: "USD" },
    });
    await db.collection(EVALUATIONS_COLLECTION).insertOne({
      _id: evaluationId,
      organizationId: testOrgId,
      teamId,
      presetId,
      modelIds: [modelId],
      name: "Nightly",
    });
    await db.collection(MODEL_MATCHERS_COLLECTION).insertOne({
      _id: matcherId,
      organizationId: testOrgId,
      teamId,
      presetId,
      prompt: "hello",
      models: [
        {
          inferenceId: "missing/model",
          displayName: "Missing",
          providerSlug: "missing",
        },
      ],
    });
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        _id: chargeId,
        organizationId: testOrgId,
        amount: -4,
        reason: "evaluation_run",
        evaluationId,
        createdAt: new Date(),
      },
      {
        organizationId: testOrgId,
        amount: -2,
        reason: "model_matcher",
        referenceId: matcherId.toString(),
        createdAt: new Date(),
      },
      {
        organizationId: testOrgId,
        amount: 4,
        reason: "refund",
        referenceId: evaluationId.toString(),
        evaluationId,
        createdAt: new Date(),
      },
    ]);

    const first = await backfillCreditSpend(db);
    expect(first.chargesUpdated).toBe(2);
    expect(first.refundsUpdated).toBe(1);
    const again = await backfillCreditSpend(db);
    expect(again.chargesUpdated).toBe(0);
    expect(again.refundsUpdated).toBe(0);

    const evalCharge = await db
      .collection(CREDIT_USAGE_RECORDS_COLLECTION)
      .findOne({ _id: chargeId });
    expect(evalCharge?.activityId).toBe(evaluationId.toString());
    expect(evalCharge?.teamId).toEqual(teamId);
    expect(evalCharge?.workspaceId).toEqual(presetId);
    expect(evalCharge?.models?.[0]?.rateSource).toBe("backfill");
    expect(evalCharge?.models?.[0]?.input1kTokens).toBe(1.5);
    expect(evalCharge?.models?.reduce((sum: number, line: { credits: number }) => sum + line.credits, 0)).toBeCloseTo(
      -4,
      6,
    );

    const refund = await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).findOne({ reason: "refund" });
    expect(refund?.spendReason).toBe("evaluation_run");
    expect(refund?.reversesUsageId).toEqual(chargeId);
    expect(refund?.teamId).toEqual(teamId);
    expect(refund?.models?.reduce((sum: number, line: { credits: number }) => sum + line.credits, 0)).toBeCloseTo(
      4,
      6,
    );
  });
});

describe("GET credit spend routes", () => {
  it("rejects callers without billing.view", async () => {
    gate.permission = new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    const { GET } = await import("../../../../../pages/api/orgs/[orgId]/billing/spend.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/orgs/x/billing/spend"),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(403);
  });

  it("returns the org summary for a billing reader", async () => {
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
      organizationId: testOrgId,
      amount: -8,
      reason: "quick_prompt",
      activityId: "prompt-9",
      createdAt: new Date(),
    });
    const { GET } = await import("../../../../../pages/api/orgs/[orgId]/billing/spend.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/orgs/x/billing/spend?reason=quick_prompt"),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.totalSpent).toBe(8);
    expect(body.byReason[0]?.reason).toBe("quick_prompt");
  });

  it("rejects a non-superadmin on the admin route", async () => {
    gate.superadmin = new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    const { GET } = await import("../../../../../pages/api/admin/billing/[orgId]/spend.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/admin/billing/x/spend"),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(403);
  });

  it("returns the org summary from the spend route", async () => {
    const member = new ObjectId();
    await db.collection("users").insertOne({ _id: member, name: "Ada", email: "ada@example.com" });
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertOne({
      organizationId: testOrgId,
      amount: -3,
      reason: "evaluation_run",
      activityId: "eval-1",
      createdBy: member,
      createdAt: new Date(),
    });
    const { GET } = await import("../../../../../pages/api/orgs/[orgId]/spend/index.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/orgs/x/spend"),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.totalSpent).toBe(3);
    expect(body.byMember[0]).toMatchObject({ id: member.toString(), name: "Ada", credits: 3 });
  });

  it("forces a member to their own execution lines", async () => {
    gate.permission = new Response(JSON.stringify({ error: "Forbidden" }), { status: 403 });
    const self = new ObjectId("6567a1b2c3d4e5f607182930");
    const other = new ObjectId();
    const createdAt = new Date();
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        organizationId: testOrgId,
        amount: -2,
        reason: "quick_prompt",
        activityId: "mine",
        createdBy: self,
        createdAt,
      },
      {
        organizationId: testOrgId,
        amount: -9,
        reason: "quick_prompt",
        activityId: "theirs",
        createdBy: other,
        createdAt,
      },
    ]);
    const { GET } = await import("../../../../../pages/api/orgs/[orgId]/spend/executions.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(
        `http://localhost/api/orgs/x/spend/executions?createdBy=${other.toString()}`,
      ),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.executions).toHaveLength(1);
    expect(body.executions[0].activityId).toBe("mine");
  });

  it("lets a billing reader filter executions to one member", async () => {
    const other = new ObjectId();
    const createdAt = new Date();
    await db.collection(CREDIT_USAGE_RECORDS_COLLECTION).insertMany([
      {
        organizationId: testOrgId,
        amount: -2,
        reason: "quick_prompt",
        activityId: "mine",
        createdBy: new ObjectId("6567a1b2c3d4e5f607182930"),
        createdAt,
      },
      {
        organizationId: testOrgId,
        amount: -9,
        reason: "evaluation_run",
        activityId: "theirs",
        createdBy: other,
        createdAt,
      },
    ]);
    const { GET } = await import("../../../../../pages/api/orgs/[orgId]/spend/executions.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request(
        `http://localhost/api/orgs/x/spend/executions?createdBy=${other.toString()}`,
      ),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.executions.map((row: { activityId: string }) => row.activityId)).toEqual(["theirs"]);
  });

  it("rejects an invalid reason", async () => {
    const { GET } = await import("../../../../../pages/api/orgs/[orgId]/billing/spend.js");
    const res = await GET({
      params: { orgId: testOrgId.toString() },
      request: new Request("http://localhost/api/orgs/x/billing/spend?reason=not_a_reason"),
    } as unknown as import("astro").APIContext);
    expect(res.status).toBe(400);
  });
});
