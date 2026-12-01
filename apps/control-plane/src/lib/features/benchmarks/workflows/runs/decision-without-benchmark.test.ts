import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { MongoMemoryServer } from "mongodb-memory-server";

const modelId = new ObjectId().toString();
vi.mock("../../../model-registry/workflows/catalog/inference-registry.service", () => ({
  InferenceRegistryService: class {
    async resolveCatalogModelIds(ids: string[]) {
      const byInferenceId: Record<string, string> = {};
      for (const id of ids) if (id === "openai/gpt-x") byInferenceId[id] = modelId;
      return { modelIds: Object.values(byInferenceId), unresolvedInferenceIds: [], byInferenceId };
    }
  },
}));

const { BenchmarkService } = await import("./benchmark.service");
const { checkNoBenchmarkReason, shortlistedModel, DecisionWithoutBenchmarkError } = await import("./decision-without-benchmark");
const { DecisionHistoryService } = await import("./decision-history.service");

const REASON = "Internal summarising tool, low risk; deadline before a dataset exists.";

describe("shortlistedModel", () => {
  const match = {
    models: [{ inferenceId: "a/new", displayName: "New", providerSlug: "a", rank: 1, finalScore: 1 }],
    outputs: [],
    runs: [
      {
        id: "r1",
        prompt: "p",
        status: "completed",
        createdAt: new Date(),
        models: [{ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai", rank: 1, finalScore: 1 }],
        outputs: [{ inferenceId: "openai/gpt-x", costProjection: { projectedMonthlyCostUsd: 12, projectedCostPerRequestUsd: 0.01, projectedAnnualCostUsd: 144 } }],
      },
    ],
  };

  it("finds a model from any run, with that run's cost projection", () => {
    expect(shortlistedModel(match as never, "openai/gpt-x")).toEqual({
      displayName: "GPT X",
      providerSlug: "openai",
      costs: { projectedMonthlyCostUsd: 12, projectedCostPerRequestUsd: 0.01 },
    });
    expect(() => shortlistedModel(match as never, "other/model")).toThrow(DecisionWithoutBenchmarkError);
  });

  it("asks for a written reason of 20 characters or more", () => {
    expect(() => checkNoBenchmarkReason("   quick   ")).toThrow(/at least 20/);
    expect(checkNoBenchmarkReason(`  ${REASON}  `)).toBe(REASON);
  });
});

describe("approving a model without a benchmark", () => {
  let server: MongoMemoryServer;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const workspaceId = new ObjectId();
  const matchId = new ObjectId();
  const proposer = { actorId: new ObjectId(), headers: new Headers() };
  const approver = { actorId: new ObjectId(), headers: new Headers() };

  beforeAll(async () => {
    server = await MongoMemoryServer.create();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db("decision-without-benchmark");
    const now = new Date();
    await db.collection("presets").insertOne({ _id: workspaceId, organizationId: orgId, teamId, name: "Support bot", createdAt: now, updatedAt: now });
    // The approver holds benchmark.approve through an org-level role; the proposer doesn't.
    const approve = new ObjectId();
    const adminRole = new ObjectId();
    await db.collection("permissions").insertOne({ _id: approve, key: "benchmark.approve" });
    await db.collection("rolePermissions").insertOne({ roleId: adminRole, permissionId: approve });
    await db.collection("memberships").insertMany([
      { organizationId: orgId, userId: approver.actorId, roleId: adminRole, teamId: null, status: "active" },
      { organizationId: orgId, userId: proposer.actorId, roleId: new ObjectId(), teamId, status: "active" },
    ]);
    await db.collection("quickCompares").insertOne({
      _id: matchId,
      organizationId: orgId,
      teamId,
      presetId: workspaceId,
      prompt: "Summarise this ticket",
      status: "completed",
      models: [{ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai", rank: 1, finalScore: 1 }],
      outputs: [],
      winnerInferenceId: "openai/gpt-x",
      createdAt: now,
      updatedAt: now,
    });
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  it("refuses models outside the workspace's Quick Compares and short reasons", async () => {
    const service = new BenchmarkService(db, orgId);
    await expect(
      service.proposeWithoutBenchmark({ workspaceId, quickCompareId: matchId, inferenceId: "other/model", reason: REASON }, proposer),
    ).rejects.toThrow("Pick a model this Quick Compare ran.");
    await expect(
      service.proposeWithoutBenchmark({ workspaceId, quickCompareId: matchId, inferenceId: "openai/gpt-x", reason: "because" }, proposer),
    ).rejects.toThrow(/at least 20/);
    await expect(
      service.proposeWithoutBenchmark({ workspaceId: new ObjectId(), quickCompareId: matchId, inferenceId: "openai/gpt-x", reason: REASON }, proposer),
    ).rejects.toThrow("The workspace was not found.");
  });

  it("records the proposal, needs someone else to approve it, and keeps the reason on the approval", async () => {
    const service = new BenchmarkService(db, orgId);
    const record = await service.proposeWithoutBenchmark(
      { workspaceId, quickCompareId: matchId, inferenceId: "openai/gpt-x", reason: REASON },
      proposer,
    );
    expect(record).toMatchObject({
      kind: "decision",
      status: "active",
      presetId: workspaceId,
      recommendation: {
        modelId,
        tier: "manual",
        status: "proposed",
        withoutBenchmark: { reason: REASON, quickCompareId: matchId.toString(), modelName: "GPT X" },
      },
      recommendations: { selectedTier: "manual", presetName: "Support bot" },
    });
    expect(record.datasetId).toBeUndefined();

    // The request to approve reaches the approver, not the proposer.
    const proposed = await db.collection("notifications").find({ eventType: "benchmark.decision.proposed" }).toArray();
    expect(proposed.map((row) => row.userId.toString())).toEqual([approver.actorId.toString()]);

    await expect(service.reviewRecommendation(record._id, { decision: "approve" }, proposer)).rejects.toThrow(/someone else/);
    const { benchmark } = await service.reviewRecommendation(record._id, { decision: "approve" }, approver);
    const approvedNote = await db.collection("notifications").find({ eventType: "benchmark.decision.approved" }).toArray();
    expect(approvedNote.map((row) => row.userId.toString())).toEqual([proposer.actorId.toString()]);
    expect(benchmark.approvedModel).toMatchObject({
      modelId,
      tier: "manual",
      approvedBy: approver.actorId,
      withoutBenchmark: { reason: REASON },
    });

    // Workspace pages see it; benchmark lists don't.
    const grouped = await service.listDefinitionsWithRuns(workspaceId);
    expect(grouped.map(({ definition }) => definition._id.toString())).toEqual([record._id.toString()]);
    expect(await service.listBenchmarks(teamId)).toEqual([]);
    expect(await service.listBenchmarks(undefined, undefined, undefined, workspaceId)).toEqual([]);

    // Decision history shows it with the reason, and its detail has no dataset.
    const history = await new DecisionHistoryService(db, orgId).getDecisionHistory({ limit: 10, offset: 0 });
    expect(history.decisions[0]).toMatchObject({
      tierChosen: "manual",
      decisionStatus: "approved",
      datasetId: "",
      withoutBenchmark: { reason: REASON },
      selectedModel: { modelName: "GPT X" },
    });
    const detail = await new DecisionHistoryService(db, orgId).getDecisionDetail(record._id);
    expect(detail?.datasetName).toBeNull();
    expect(detail?.timeline[0].label).toBe("Model picked without a benchmark");
  });
});
