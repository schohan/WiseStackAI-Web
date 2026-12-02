import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../helpers/mongodb";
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
let workspaceId: ObjectId;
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
  workspaceId = new ObjectId();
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
  await db.collection("presets").insertOne({
    _id: workspaceId,
    organizationId: orgId,
    teamId,
    name: "Support",
  });
});

describe("CostGuardrailService", () => {
  it("resolves workspace, team, then organization policy precedence", async () => {
    const service = new CostGuardrailService(db, orgId);
    await service.upsert(
      {
        scope: "organization",
        maxProjectedMonthlyUsd: 500,
        preferredStrategy: "balanced",
      },
      context,
    );
    await service.upsert(
      {
        scope: "team",
        teamId: teamId.toString(),
        maxProjectedMonthlyUsd: 300,
        preferredStrategy: "lowest_cost",
      },
      context,
    );

    expect(
      (
        await service.getEffective({
          teamId: teamId.toString(),
          workspaceId: workspaceId.toString(),
        })
      )?.maxProjectedMonthlyUsd,
    ).toBe(300);

    await service.upsert(
      {
        scope: "workspace",
        workspaceId: workspaceId.toString(),
        maxProjectedMonthlyUsd: 200,
        preferredStrategy: "highest_quality",
      },
      context,
    );
    expect(
      (await service.getEffective({ workspaceId: workspaceId.toString() }))
        ?.maxProjectedMonthlyUsd,
    ).toBe(200);
  });

  it("warns first, then persists an audited override with a reason", async () => {
    const service = new CostGuardrailService(db, orgId);
    await service.upsert(
      {
        scope: "workspace",
        workspaceId: workspaceId.toString(),
        maxProjectedMonthlyUsd: 100,
        preferredStrategy: "balanced",
      },
      context,
    );
    const selection = {
      teamId: teamId.toString(),
      workspaceId: workspaceId.toString(),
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

describe("Decision Governance", () => {
  it("requires a nonblank override before submitting, and shows the approved decision's evidence to its tenant only", async () => {
    const guardrails = new CostGuardrailService(db, orgId);
    await guardrails.upsert({
      scope: "workspace", workspaceId: String(workspaceId), maxProjectedMonthlyUsd: 100,
      preferredStrategy: "balanced",
    }, context);
    const modelId = new ObjectId();
    const { insertedId: benchmarkId } = await db.collection(BENCHMARKS_COLLECTION).insertOne({
      organizationId: orgId, teamId, presetId: workspaceId, modelIds: [modelId],
      datasetId: new ObjectId(), name: "Ready to select", status: "completed", createdAt: new Date(),
      recommendations: { recommendations: [{ tier: "balanced", modelId: String(modelId), projectedMonthlyCostUsd: 125 }] },
    });
    await db.collection("users").insertOne({ _id: actorId, name: "Decision Owner" });
    const benchmarks = new BenchmarkService(db, orgId);
    const history = new DecisionHistoryService(db, orgId);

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
