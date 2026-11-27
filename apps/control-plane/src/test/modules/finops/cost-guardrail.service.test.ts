import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import {
  clearTestDb,
  setupTestDb,
  teardownTestDb,
} from "../../helpers/mongodb";
import { CostGuardrailService } from "../../../lib/features/finops/workflows/portfolio/cost-guardrail.service";
import { DecisionHistoryService } from "../../../lib/features/evaluations/workflows/runs/decision-history.service";
import { EvaluationService } from "../../../lib/features/evaluations/workflows/runs/evaluation.service";
import { EVALUATIONS_COLLECTION } from "../../../lib/features/evaluations/workflows/runs/evaluation.schema";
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
      selectionType: "champion" as const,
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
  it("requires a nonblank override before saving a champion and exposes decision evidence to its tenant", async () => {
    const guardrails = new CostGuardrailService(db, orgId);
    await guardrails.upsert({
      scope: "workspace", workspaceId: String(workspaceId), maxProjectedMonthlyUsd: 100,
      preferredStrategy: "balanced",
    }, context);
    const modelId = new ObjectId();
    const { insertedId: evaluationId } = await db.collection(EVALUATIONS_COLLECTION).insertOne({
      organizationId: orgId, teamId, presetId: workspaceId, modelIds: [modelId],
      datasetId: new ObjectId(), name: "Ready to select", status: "completed", createdAt: new Date(),
      recommendations: { recommendations: [{ tier: "balanced", modelId: String(modelId), projectedMonthlyCostUsd: 125 }] },
    });
    await db.collection("user").insertOne({ _id: actorId, name: "Decision Owner" });
    const evaluations = new EvaluationService(db, orgId);
    const history = new DecisionHistoryService(db, orgId);

    await expect(evaluations.acceptChampion(evaluationId, {
      tier: "balanced", guardrailOverrideReason: "   ",
    }, context)).rejects.toBeInstanceOf(CostGuardrailWarningError);
    await expect(history.getDecisionDetail(evaluationId)).resolves.toBeNull();
    expect(await db.collection(COST_GUARDRAIL_OVERRIDES_COLLECTION).countDocuments()).toBe(0);

    await evaluations.acceptChampion(evaluationId, {
      tier: "balanced", reason: "Best evaluation results", guardrailOverrideReason: "Approved launch budget",
    }, context);
    const decision = await history.getDecisionDetail(evaluationId);
    expect(decision).toMatchObject({
      selectedByName: "Decision Owner",
      evaluation: {
        championSelection: { modelId: String(modelId), acceptedBy: actorId },
        recommendations: { selectionReason: "Best evaluation results", overrideReason: "Approved launch budget" },
      },
    });
    expect(decision?.timeline.map((event) => event.action)).toEqual(expect.arrayContaining([
      "recommendation.select", "evaluation.champion.accept", "finops.guardrail.override",
    ]));
    await expect(new DecisionHistoryService(db, new ObjectId()).getDecisionDetail(evaluationId)).resolves.toBeNull();
  });
});
