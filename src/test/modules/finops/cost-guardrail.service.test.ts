import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../helpers/mongodb";
import { WorkloadProfileService } from "../../../lib/features/finops/workflows/portfolio/workload-profile.service";
import { CostGuardrailService } from "../../../lib/features/finops/workflows/portfolio/cost-guardrail.service";
import { DecisionHistoryService } from "../../../lib/features/benchmarks/workflows/runs/decision-history.service";
import { BenchmarkService } from "../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BENCHMARKS_COLLECTION } from "../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import {
  COST_GUARDRAIL_OVERRIDES_COLLECTION,
  CostGuardrailWarningError,
} from "../../../lib/features/finops/workflows/portfolio/cost-guardrail.schema";

let db: Db;
let orgId: ObjectId;
let teamId: ObjectId;
let projectId: ObjectId;
const actorId = new ObjectId();
const context = {
  headers: new Headers({ "user-agent": "vitest" }),
  actorId,
};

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
  projectId = new ObjectId();
  await db.collection("organizations").insertOne({
    _id: orgId,
    name: "FinOps test",
    plan: "enterprise",
  });
  await db.collection("teams").insertOne({
    _id: teamId,
    organizationId: orgId,
    name: "FinOps",
  });
  await db.collection("projects").insertOne({
    _id: projectId,
    organizationId: orgId,
    teamId,
    name: "Support",
  });
});

describe("CostGuardrailService", () => {
  it("resolves project, team, then organization policy precedence", async () => {
    const service = new CostGuardrailService(db, orgId);
    await service.upsert(
      {
        scope: "organization",
        maxProjectedMonthlyUsd: 500,
      },
      context,
    );
    await service.upsert(
      {
        scope: "team",
        teamId: teamId.toString(),
        maxProjectedMonthlyUsd: 300,
      },
      context,
    );

    expect(
      (
        await service.getEffective({
          teamId: teamId.toString(),
          projectId: projectId.toString(),
        })
      )?.maxProjectedMonthlyUsd,
    ).toBe(300);

    await service.upsert(
      {
        scope: "project",
        projectId: projectId.toString(),
        maxProjectedMonthlyUsd: 200,
      },
      context,
    );
    expect(
      (await service.getEffective({ projectId: projectId.toString() }))
        ?.maxProjectedMonthlyUsd,
    ).toBe(200);
  });

  it("warns first, then persists an audited override with a reason", async () => {
    const service = new CostGuardrailService(db, orgId);
    await service.upsert(
      {
        scope: "project",
        projectId: projectId.toString(),
        maxProjectedMonthlyUsd: 100,
      },
      context,
    );
    const selection = {
      teamId: teamId.toString(),
      projectId: projectId.toString(),
      selectionType: "approval" as const,
      resourceId: new ObjectId(),
      modelId: new ObjectId().toString(),
      costs: { projectedMonthlyCostUsd: 125 },
      ctx: context,
    };

    await expect(service.enforceSelection(selection)).rejects.toBeInstanceOf(
      CostGuardrailWarningError,
    );
    expect(
      await db
        .collection(COST_GUARDRAIL_OVERRIDES_COLLECTION)
        .countDocuments(),
    ).toBe(0);

    await expect(
      service.enforceSelection({
        ...selection,
        overrideReason: "Approved launch exception",
      }),
    ).resolves.toHaveLength(1);
    const override = await db
      .collection(COST_GUARDRAIL_OVERRIDES_COLLECTION)
      .findOne({ organizationId: orgId });
    expect(override?.reason).toBe("Approved launch exception");
    expect(
      await db
        .collection("auditLogs")
        .countDocuments({ action: "finops.guardrail.override" }),
    ).toBe(1);
  });
});

describe("estimates added after a run", () => {
  it("checks the limit against the plan as it is now, not the cost the run recorded", async () => {
    const guardrails = new CostGuardrailService(db, orgId);
    const plans = new WorkloadProfileService(db, orgId);
    await guardrails.upsert({ scope: "project", projectId: String(projectId), maxProjectedMonthlyUsd: 100 }, context);
    const modelId = new ObjectId();
    await db.collection("stagedModels").insertOne({ _id: modelId, pricing: { input1kTokens: 0.01, output1kTokens: 0.01, currency: "USD" } });
    const submit = (costs = {}) => guardrails.enforceSelection({
      projectId: String(projectId), selectionType: "approval", resourceId: new ObjectId(), modelId: String(modelId), costs, ctx: context,
    });
    const expect1kTokensEach = (requestsPerPeriod: number) => plans.upsert({
      scope: "project", projectId: String(projectId), name: "Plan",
      scenarios: { base: { requestsPerPeriod, requestPeriod: "month", inputTokensPerRequest: 1_000, outputTokensPerRequest: 0, daysPerMonth: 30 } },
    }, actorId);

    await expect(submit()).rejects.toThrow("guardrail");
    await expect1kTokensEach(1_000); // $10 a month
    await expect(submit()).resolves.toEqual([]);
    await expect(submit({ projectedMonthlyCostUsd: 900 })).resolves.toEqual([]);
    await expect1kTokensEach(20_000); // $200 a month
    await expect(submit({ projectedMonthlyCostUsd: 1 })).rejects.toMatchObject({ warnings: [{ actualUsd: 200 }] });
  });

  it("records the current estimate on the submitted decision", async () => {
    const modelId = new ObjectId();
    await db.collection("stagedModels").insertOne({ _id: modelId, pricing: { input1kTokens: 0.01, output1kTokens: 0.01, currency: "USD" } });
    const { insertedId } = await db.collection(BENCHMARKS_COLLECTION).insertOne({
      organizationId: orgId, teamId, projectId, modelIds: [modelId], datasetId: new ObjectId(), name: "Run", status: "completed", createdAt: new Date(),
      recommendations: { recommendations: [
        { tier: "balanced", modelId: String(modelId), modelName: "Picked", observedTestRunCostUsd: 0.5 },
        { tier: "budget", modelId: String(new ObjectId()), modelName: "Other" },
      ] },
    });
    await new WorkloadProfileService(db, orgId).upsert({
      scope: "project", projectId: String(projectId), name: "Plan",
      scenarios: { base: { requestsPerPeriod: 1_000, requestPeriod: "month", inputTokensPerRequest: 1_000, outputTokensPerRequest: 0, daysPerMonth: 30 } },
    }, actorId);

    const { benchmark } = await new BenchmarkService(db, orgId).submitRecommendation(insertedId, { tier: "balanced", reason: "Best results" }, context);
    const [picked, other] = benchmark.recommendations!.recommendations;
    expect(picked).toMatchObject({ projectedMonthlyCostUsd: 10, projectedAnnualCostUsd: 120, observedTestRunCostUsd: 0.5 });
    expect(other).not.toHaveProperty("projectedMonthlyCostUsd");
  });
});

describe("Decision Governance", () => {
  it("needs a reason to finalize a benchmark pick where approvals are off", async () => {
    const modelId = new ObjectId();
    const { insertedId } = await db.collection(BENCHMARKS_COLLECTION).insertOne({
      organizationId: orgId, teamId, projectId, modelIds: [modelId], datasetId: new ObjectId(), name: "Run", status: "completed", createdAt: new Date(),
      recommendations: { recommendations: [{ tier: "balanced", modelId: String(modelId), modelName: "Picked" }] },
    });
    const service = new BenchmarkService(db, orgId);
    await expect(service.submitRecommendation(insertedId, { tier: "balanced", reason: " " }, context)).rejects.toThrow(/Write why/);
    const { proposal } = await service.submitRecommendation(insertedId, { tier: "balanced", reason: "Best results" }, context);
    expect(proposal.status).toBe("approved");
  });

  it("requires a nonblank override before submitting, and shows the approved decision's evidence to its tenant only", async () => {
    const guardrails = new CostGuardrailService(db, orgId);
    await guardrails.upsert({
      scope: "project", projectId: String(projectId), maxProjectedMonthlyUsd: 100,
    }, context);
    const modelId = new ObjectId();
    const { insertedId: benchmarkId } = await db.collection(BENCHMARKS_COLLECTION).insertOne({
      organizationId: orgId, teamId, projectId: projectId, modelIds: [modelId],
      datasetId: new ObjectId(), name: "Ready to select", status: "completed", createdAt: new Date(),
      recommendations: { recommendations: [{ tier: "balanced", modelId: String(modelId), projectedMonthlyCostUsd: 125 }] },
    });
    await db.collection("users").insertOne({ _id: actorId, name: "Decision Owner" });
    const benchmarks = new BenchmarkService(db, orgId);
    const history = new DecisionHistoryService(db, orgId);
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { "settings.governance.approval.requireApproval": true } });

    // Submitting runs the guardrail; a blank override reason is refused and nothing is saved.
    await expect(benchmarks.submitRecommendation(benchmarkId, {
      tier: "balanced", guardrailOverrideReason: "   ",
    }, context)).rejects.toBeInstanceOf(CostGuardrailWarningError);
    await expect(history.getDecisionDetail(benchmarkId)).resolves.toBeNull();
    expect(await db.collection(COST_GUARDRAIL_OVERRIDES_COLLECTION).countDocuments()).toBe(0);

    await benchmarks.submitRecommendation(benchmarkId, {
      tier: "balanced", reason: "Best benchmark results", guardrailOverrideReason: "Approved launch budget",
    }, context);
    // Someone else approves it; only then is it the approved model.
    const approver = { ...context, actorId: new ObjectId() };
    await benchmarks.reviewRecommendation(benchmarkId, { decision: "approve" }, approver);
    const decision = await history.getDecisionDetail(benchmarkId);
    expect(decision).toMatchObject({
      selectedByName: "Decision Owner",
      benchmark: {
        approvedModel: { modelId: String(modelId), acceptedBy: actorId, approvedBy: approver.actorId },
        recommendations: { selectionReason: "Best benchmark results", overrideReason: "Approved launch budget" },
      },
    });
    expect(decision?.timeline.map((event) => event.action)).toEqual(expect.arrayContaining([
      // The proposal and approval come from the decision's own history (with actor and note).
      "recommendation.select", "decision.proposed", "decision.approved", "finops.guardrail.override",
    ]));
    await expect(new DecisionHistoryService(db, new ObjectId()).getDecisionDetail(benchmarkId)).resolves.toBeNull();
  });
});
