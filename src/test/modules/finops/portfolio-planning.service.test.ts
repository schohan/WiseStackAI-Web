import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";
import { PortfolioPlanningService } from "../../../lib/features/finops/workflows/portfolio/portfolio-planning.service";
import { ProjectService } from "../../../lib/modules/projects/project.service";

let db: Db;
let orgId: ObjectId;
let projectId: ObjectId;
let providerId: ObjectId;

beforeAll(async () => {
  db = await setupTestDb();
});
afterAll(async () => {
  await teardownTestDb();
});
beforeEach(async () => {
  await clearTestDb();
  [orgId, projectId, providerId] = [new ObjectId(), new ObjectId(), new ObjectId()];
  await db.collection("organizations").insertOne({ _id: orgId, name: "Planning test", plan: "enterprise" });
  await db.collection("projects").insertOne({
    _id: projectId, organizationId: orgId, name: "Support", requirements: { taskType: "general" },
  });
  await db.collection("providers").insertOne({ _id: providerId, slug: "acme", name: "Acme" });
});

async function model(name: string, pricePer1k: number, score?: number, capabilities = ["Chat"]): Promise<string> {
  const _id = new ObjectId();
  await db.collection("stagedModels").insertOne({
    _id, providerId, modelSlug: name, displayName: name, status: "active", capabilities,
    contextWindow: 8_000, pricing: { input1kTokens: pricePer1k, output1kTokens: pricePer1k, currency: "USD" },
    leaderboardScores: score === undefined ? {} : { artificialAnalysisIntelligenceIndex: score },
  });
  await db.collection<{ id: string }>("inferenceModels").insertOne(listing(name, pricePer1k, _id, capabilities));
  return _id.toString();
}

const listing = (name: string, price: number, stagedModelId: ObjectId, capabilities: string[]) => ({
  id: `acme/${name}`, name, status: "active", capabilities, stagedModelId: stagedModelId.toString(),
  pricing: { input1kTokens: price, output1kTokens: price, currency: "USD" },
});

async function plan(requestsPerPeriod: number, inputTokensPerRequest = 1_000, outputTokensPerRequest = 0, range: { low?: number; high?: number } = {}) {
  const at = (requests: number) => ({ requestsPerPeriod: requests, requestPeriod: "month", inputTokensPerRequest, outputTokensPerRequest, daysPerMonth: 30 });
  await db.collection("workloadProfiles").insertOne({
    organizationId: orgId, projectId, scope: "project", name: "Base workload", assumptions: [],
    scenarios: {
      base: at(requestsPerPeriod),
      ...(range.low === undefined ? {} : { low: at(range.low) }),
      ...(range.high === undefined ? {} : { high: at(range.high) }),
    },
    // Set by hand, except where a test uses the form's starting numbers.
    ...(requestsPerPeriod === 10_000 ? {} : { sources: { requests: "estimate", inputTokens: "estimate", outputTokens: "estimate" } }),
  });
}

async function approval(modelId: string, fields: Record<string, unknown> = {}, approved: Record<string, unknown> = {}) {
  const { insertedId } = await db.collection("benchmarks").insertOne({
    organizationId: orgId, projectId, name: "Run", status: "completed", updatedAt: new Date(),
    approvedModel: { modelId, tier: "balanced", acceptedAt: new Date("2026-12-10"), ...approved }, ...fields,
  });
  return insertedId;
}

const dashboard = () => new PortfolioPlanningService(db, orgId).getDashboard();
const runCost = (modelId: string, cost: number) => ({
  recommendations: { recommendations: [{ tier: "balanced", modelId, observedTestRunCostUsd: cost }] },
});

describe("PortfolioPlanningService", () => {
  it("counts each scenario's current approval once and splits the plan between them", async () => {
    const [first, second, replaced] = [await model("first", 0.01), await model("second", 0.03), await model("replaced", 9)];
    await plan(1_000);
    // A benchmark and its run both hold the approval.
    const definitionId = await approval(first, { scenarioId: "PII_DETECTION", kind: "definition", status: "active" });
    await approval(first, { scenarioId: "PII_DETECTION", kind: "run", definitionId });
    await approval(second, {}, { acceptedAt: new Date("2026-12-12") });
    await approval(replaced, {}, { supersededAt: new Date("2026-12-12") });
    await approval(replaced, { scenarioId: "DRIFT_DETECTION", status: "archived" });

    const { projects: [project], summary } = await dashboard();
    expect(project!.approvals.map((item) => [item.modelName, item.projectedEconomics?.projectedMonthlyCostUsd])).toEqual([
      ["second", 15],
      ["first", 5],
    ]);
    expect(project!.projectedEconomics).toMatchObject({ projectedMonthlyCostUsd: 20, projectedAnnualCostUsd: 240 });
    expect(project!.projectedEconomics!.assumptions.join()).toContain("split evenly");
    expect(summary).toMatchObject({ projectedMonthlyCostUsd: 20, projectedProjectCount: 1, startingNumbersCount: 0 });
  });

  it("gives no project total while one approved model has no known price", async () => {
    await plan(1_000);
    await approval(await model("priced", 0.01));
    await approval(await model("router", -1), { scenarioId: "PII_DETECTION" });

    const { projects: [project], summary } = await dashboard();
    expect(project!.projectedEconomics).toBeNull();
    expect(summary).toMatchObject({ projectedMonthlyCostUsd: 0, projectionUnavailableCount: 1 });
  });

  it("leaves sample runs out of the benchmark run cost", async () => {
    const [sample, real] = [await model("sample", 0.01), await model("real", 0.01)];
    await approval(sample, { ...runCost(sample, 0.5), modelSnapshots: [{ runner: "mock" }] });
    await approval(real, { ...runCost(real, 0.25), modelSnapshots: [{ runner: "live" }], scenarioId: "PII_DETECTION" });

    const { projects: [project], summary } = await dashboard();
    const costs = Object.fromEntries(project!.approvals.map((item) => [item.modelName, item.observedTestRunEconomics?.observedTestRunCostUsd ?? null]));
    expect(costs).toEqual({ sample: null, real: 0.25 });
    expect(summary.observedTestRunCostUsd).toBe(0.25);
  });

  it("flags a plan that still holds the form's starting numbers", async () => {
    await plan(10_000, 1_000, 250);
    await approval(await model("approved", 0.01));

    const { projects: [project], summary } = await dashboard();
    expect(project!.workload).toMatchObject({
      requestsPerMonth: 10_000,
      sources: { requests: "default", inputTokens: "default", outputTokens: "default" },
    });
    expect(summary.startingNumbersCount).toBe(1);
  });

  it("shows the cost at the plan's low and high volume, split like the total", async () => {
    await plan(1_000, 1_000, 0, { high: 4_000 });
    await approval(await model("first", 0.01));
    await approval(await model("second", 0.03), { scenarioId: "PII_DETECTION" });

    const { projects: [project], summary } = await dashboard();
    // No low volume was given, so the range starts at the expected cost.
    expect(project!.projectedEconomics).toMatchObject({ projectedMonthlyCostUsd: 20, monthlyRange: { lowUsd: 20, highUsd: 80 } });
    expect(summary.projectedMonthlyRange).toEqual({ lowUsd: 20, highUsd: 80 });
  });

  it("finds a cheaper model for a General project wherever it sorts in the registry", async () => {
    await plan(1_000);
    await approval(await model("approved", 0.01, 30));
    await model("a-reranker", 0.001, 40, ["Reranking"]);
    for (let index = 0; index < 110; index++) await model(`m-${index}`, 0.02);
    await model("zeta:batch", 0.002, 35);
    await model("zeta", 0.004, 35);

    const { projects: [project] } = await dashboard();
    expect(project!.approvals[0]!.alternatives).toEqual([
      expect.objectContaining({ modelName: "zeta", projectedMonthlyCostUsd: 4, savingMonthlyUsd: 6 }),
    ]);
    expect(await new ProjectService(db, orgId).matchProjectToModels(projectId)).toHaveLength(100);
  });
});
