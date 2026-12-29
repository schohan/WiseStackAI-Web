import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";

const modelA = new ObjectId().toString();
const modelB = new ObjectId().toString();
vi.mock("../../../model-registry/workflows/catalog/inference-registry.service", () => ({
  InferenceRegistryService: class {
    async resolveCatalogModelIds(ids: string[]) {
      const known: Record<string, string> = { "openai/gpt-a": modelA, "openai/gpt-b": modelB };
      const byInferenceId: Record<string, string> = {};
      for (const id of ids) if (known[id]) byInferenceId[id] = known[id];
      return { modelIds: Object.values(byInferenceId), unresolvedInferenceIds: [], byInferenceId };
    }
  },
}));

const { BenchmarkService } = await import("./benchmark.service");
const { DecisionHistoryService, decisionStatusOf } = await import("./decision-history.service");
const { describeReplacedApprovals, findApprovalsToReplace, findApprovalWatches, watchToCarry } = await import("./approval-supersede");
const { scenarioKey, isCurrentApproval } = await import("../../../../find/approval-scope");
const { splitCurrentApproval, migration040ApprovalPerScenario } = await import("../../../../db/migrations/040-approval-per-scenario");

const REASON = "Internal summarising tool, low risk; deadline before a dataset exists.";

describe("scenarioKey", () => {
  it("treats a missing or blank scenario as General", () => {
    expect(scenarioKey(undefined)).toBe("general");
    expect(scenarioKey(null)).toBe("general");
    expect(scenarioKey(" ")).toBe("general");
    expect(scenarioKey("DOC_QA")).toBe("DOC_QA");
  });
});

describe("watchToCarry", () => {
  const actor = new ObjectId();
  const now = new Date("2026-12-04T00:00:00Z");
  it("carries the newest enabled watch, and never re-runs for a decision record", () => {
    const older = { enabled: true, enabledAt: new Date("2026-01-01"), types: ["pricing" as const] };
    const newer = { enabled: true, enabledAt: new Date("2026-02-01"), types: ["economic" as const], maxChallengers: 5 };
    expect(watchToCarry([{ driftWatch: older }, { driftWatch: newer }], { kind: "definition" }, actor, now)).toEqual({
      ...newer,
      enabledAt: now,
      enabledBy: actor,
    });
    expect(watchToCarry([{ driftWatch: newer }], { kind: "decision" }, actor, now)?.functionalRecheck).toBe(false);
  });
  it("carries nothing when no watch was on or the target already watches", () => {
    expect(watchToCarry([{}, { driftWatch: { enabled: false } }], { kind: "definition" }, actor, now)).toBeNull();
    expect(watchToCarry([{ driftWatch: { enabled: true } }], { kind: "definition", driftWatch: { enabled: true } }, actor, now)).toBeNull();
  });
});

describe("splitCurrentApproval", () => {
  const at = (iso: string) => new Date(iso);
  it("keeps the newest approval and its definition copy, and replaces the rest", () => {
    const definition = { _id: new ObjectId(), kind: "definition" as const, approvedModel: { modelId: "b", tier: "balanced" as const, acceptedAt: at("2026-02-01"), acceptedBy: new ObjectId() } };
    const run = { _id: new ObjectId(), kind: "run" as const, definitionId: definition._id, approvedModel: { ...definition.approvedModel } };
    const old = { _id: new ObjectId(), kind: "decision" as const, approvedModel: { modelId: "a", tier: "manual" as const, acceptedAt: at("2026-01-01"), acceptedBy: new ObjectId() } };
    const { current, replaced } = splitCurrentApproval([definition, old, run]);
    expect(current?._id).toEqual(run._id);
    expect(replaced.map((record) => record._id)).toEqual([old._id]);
  });
});

describe("approval per project and scenario", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const projectId = new ObjectId();
  const otherProjectId = new ObjectId();
  const docQaMatch = new ObjectId();
  const chatMatch = new ObjectId();
  const otherProjectMatch = new ObjectId();
  const proposer = { actorId: new ObjectId(), headers: new Headers() };
  const approver = { actorId: new ObjectId(), headers: new Headers() };

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("approval-per-scenario"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    const now = new Date();
    await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "growth", settings: { governance: { approval: { requireApproval: true } } } });
    await db.collection("projects").insertMany([
      { _id: projectId, organizationId: orgId, teamId, name: "Support bot", createdBy: proposer.actorId, createdAt: now, updatedAt: now },
      { _id: otherProjectId, organizationId: orgId, teamId, name: "Other", createdBy: proposer.actorId, createdAt: now, updatedAt: now },
    ]);
    const approve = new ObjectId();
    const adminRole = new ObjectId();
    await db.collection("permissions").insertOne({ _id: approve, key: "benchmark.approve" });
    await db.collection("rolePermissions").insertOne({ roleId: adminRole, permissionId: approve });
    await db.collection("memberships").insertMany([
      { organizationId: orgId, userId: approver.actorId, roleId: adminRole, teamId: null, status: "active" },
      { organizationId: orgId, userId: proposer.actorId, roleId: new ObjectId(), teamId, status: "active" },
    ]);
    await db.collection("users").insertMany([
      { _id: proposer.actorId, name: "Pat Proposer", email: "pat@acme.test" },
      { _id: approver.actorId, name: "Avery Approver", email: "avery@acme.test" },
    ]);
    await db.collection("stagedModels").insertMany([
      { _id: new ObjectId(modelA), displayName: "GPT A" },
      { _id: new ObjectId(modelB), displayName: "GPT B" },
    ]);
    const match = (id: ObjectId, project: ObjectId, scenarioId: string | null) => ({
      _id: id,
      organizationId: orgId,
      teamId,
      projectId: project,
      scenarioId,
      prompt: "Summarise this ticket",
      status: "completed",
      models: [
        { inferenceId: "openai/gpt-a", displayName: "GPT A", providerSlug: "openai", rank: 1, finalScore: 1 },
        { inferenceId: "openai/gpt-b", displayName: "GPT B", providerSlug: "openai", rank: 2, finalScore: 0.9 },
      ],
      outputs: [],
      createdAt: now,
      updatedAt: now,
    });
    await db.collection("quickCompares").insertMany([
      match(docQaMatch, projectId, "DOC_QA"),
      match(chatMatch, projectId, null),
      match(otherProjectMatch, otherProjectId, "DOC_QA"),
    ]);
  });

  async function decide(quickCompareId: ObjectId, inferenceId: string, project = projectId) {
    const service = new BenchmarkService(db, orgId);
    const record = await service.proposeWithoutBenchmark(
      { projectId: project, quickCompareId, inferenceId, reason: REASON },
      proposer,
    );
    return record;
  }

  async function approve(id: ObjectId) {
    return (await new BenchmarkService(db, orgId).reviewRecommendation(id, { decision: "approve" }, approver)).benchmark;
  }

  const load = (id: ObjectId) => db.collection("benchmarks").findOne({ _id: id }) as Promise<Record<string, any>>;

  it("takes the scenario from the Quick Compare, and General when it has none", async () => {
    expect((await decide(docQaMatch, "openai/gpt-a")).scenarioId).toBe("DOC_QA");
    expect((await decide(chatMatch, "openai/gpt-a")).scenarioId).toBeUndefined();
  });

  it("treats a run and its benchmark as one watch: shown from either, never doubled, off for both", async () => {
    const definition = new ObjectId();
    const run = new ObjectId();
    const approvedModel = { modelId: modelA, tier: "balanced" as const, acceptedAt: new Date(), acceptedBy: approver.actorId };
    const base = { organizationId: orgId, teamId: new ObjectId(), projectId: new ObjectId(), status: "active", createdAt: new Date(), updatedAt: new Date() };
    const on = { enabled: true, enabledAt: new Date("2026-01-01"), types: ["pricing"] };
    await db.collection("benchmarks").insertMany([
      { ...base, _id: definition, kind: "definition", name: "B", approvedModel },
      { ...base, _id: run, kind: "run", definitionId: definition, name: "B run", approvedModel, driftWatch: on },
    ]);
    const service = new BenchmarkService(db, orgId);
    const load = async (_id: ObjectId) => (await db.collection("benchmarks").findOne({ _id })) as never;
    expect(await service.approvalWatch(await load(definition))).toMatchObject({ enabled: true, types: ["pricing"] });
    const watches = await findApprovalWatches(db, orgId, await load(definition));
    expect(watches.map((record) => record._id)).toEqual([run]);

    await service.setDriftWatch(definition, { enabled: false }, approver);
    expect(await findApprovalWatches(db, orgId, await load(definition))).toEqual([]);
    expect(await service.approvalWatch(await load(run))).toBeUndefined();
  });

  it("names the replaced model from the run when its definition doesn't, and never shows an id", () => {
    const at = new Date("2026-01-01");
    const approvedModel = { modelId: "65a000000000000000000001", tier: "balanced", acceptedAt: at };
    const definition = { _id: new ObjectId(), kind: "definition", name: "Support", approvedModel };
    const run = { _id: new ObjectId(), kind: "run", name: "Support", approvedModel, modelSnapshots: [{ modelId: approvedModel.modelId, displayName: "GPT A" }] };
    expect(describeReplacedApprovals([run, definition] as never)).toEqual([
      { benchmarkId: definition._id.toString(), name: "Support", modelName: "GPT A", approvedAt: at.toISOString(), watched: false },
    ]);
    expect(describeReplacedApprovals([definition] as never)[0].modelName).toBe("A model that is no longer listed");
  });

  it("replaces the earlier approval in the same scenario only, keeps its history and moves its drift watch", async () => {
    const first = await decide(docQaMatch, "openai/gpt-a");
    await approve(first._id);
    const general = await decide(chatMatch, "openai/gpt-a");
    await approve(general._id);
    const elsewhere = await decide(otherProjectMatch, "openai/gpt-a", otherProjectId);
    await approve(elsewhere._id);
    await db.collection("benchmarks").updateOne(
      { _id: first._id },
      { $set: { driftWatch: { enabled: true, enabledAt: new Date("2026-01-01"), types: ["pricing"], functionalRecheck: false } } },
    );

    const second = await decide(docQaMatch, "openai/gpt-b");
    const toReplace = await findApprovalsToReplace(db, orgId, second);
    expect(describeReplacedApprovals(toReplace)).toEqual([
      expect.objectContaining({ benchmarkId: first._id.toString(), modelName: "GPT A", watched: true }),
    ]);

    const approved = await approve(second._id);
    expect(approved.driftWatch).toMatchObject({ enabled: true, types: ["pricing"], functionalRecheck: false, enabledBy: approver.actorId });

    const replaced = await load(first._id);
    expect(replaced.approvedModel.modelId).toBe(modelA);
    expect(replaced.approvedModel.supersededBy).toEqual({ benchmarkId: second._id.toString(), modelId: modelB, approvedBy: approver.actorId });
    expect(replaced.driftWatch).toBeUndefined();
    expect(decisionStatusOf(replaced as never)).toBe("superseded");
    expect(isCurrentApproval((await load(general._id)).approvedModel)).toBe(true);
    expect(isCurrentApproval((await load(elsewhere._id)).approvedModel)).toBe(true);
    expect(isCurrentApproval((await load(second._id)).approvedModel)).toBe(true);

    const audit = await db.collection("auditLogs").findOne({ action: "benchmark.approval.supersede" });
    expect(audit?.resourceId).toEqual(first._id);
    expect(audit?.after).toMatchObject({ scenarioId: "DOC_QA", driftWatchMovedTo: second._id.toString() });

    const detail = await new DecisionHistoryService(db, orgId).getDecisionDetail(first._id);
    expect(detail!.timeline.find((event) => event.action === "decision.superseded")).toMatchObject({
      label: "Replaced by a newer approval",
      actorName: "Avery Approver",
      note: "GPT B was approved for the same scenario in this project.",
    });

    const history = await new DecisionHistoryService(db, orgId).getDecisionHistory({ scenarioId: "DOC_QA", projectId: projectId.toString(), limit: 10, offset: 0 });
    expect(history.decisions.map((row) => [row.benchmarkId, row.decisionStatus])).toEqual(
      expect.arrayContaining([[first._id.toString(), "superseded"], [second._id.toString(), "approved"]]),
    );
    expect(history.total).toBe(2);
    const generalHistory = await new DecisionHistoryService(db, orgId).getDecisionHistory({ scenarioId: "general", limit: 10, offset: 0 });
    expect(generalHistory.decisions.map((row) => row.benchmarkId)).toEqual([general._id.toString()]);

    await expect(
      new BenchmarkService(db, orgId).setDriftWatch(first._id, { enabled: true }, approver),
    ).rejects.toThrow(/newer approval/);
  });

  it("replaces another benchmark's run and definition, but not the approving run's own definition", async () => {
    const now = new Date();
    const at = new Date("2026-01-01");
    const base = { organizationId: orgId, teamId, projectId, scenarioId: "DOC_QA", modelIds: [], createdBy: proposer.actorId, createdAt: now, updatedAt: now };
    const oldApproval = { modelId: modelA, tier: "balanced", acceptedAt: at, acceptedBy: proposer.actorId, approvedAt: at, approvedBy: approver.actorId };
    const oldDefinition = new ObjectId();
    const oldRun = new ObjectId();
    const definition = new ObjectId();
    const run = new ObjectId();
    await db.collection("benchmarks").insertMany([
      { ...base, _id: oldDefinition, kind: "definition", name: "Old", status: "active", approvedModel: oldApproval, driftWatch: { enabled: true, enabledAt: at } },
      { ...base, _id: oldRun, kind: "run", definitionId: oldDefinition, name: "Old", status: "completed", approvedModel: oldApproval },
      { ...base, _id: definition, kind: "definition", name: "New", status: "active" },
      {
        ...base,
        _id: run,
        kind: "run",
        definitionId: definition,
        name: "New",
        status: "completed",
        recommendation: { modelId: modelB, tier: "budget", status: "proposed", proposedAt: now, proposedBy: proposer.actorId },
      },
    ]);

    await approve(run);

    expect((await load(oldDefinition)).approvedModel.supersededAt).toBeInstanceOf(Date);
    expect((await load(oldRun)).approvedModel.supersededAt).toBeInstanceOf(Date);
    expect((await load(oldDefinition)).driftWatch).toBeUndefined();
    const newDefinition = await load(definition);
    expect(newDefinition.approvedModel).toMatchObject({ modelId: modelB });
    expect(newDefinition.approvedModel.supersededAt).toBeUndefined();
    expect(newDefinition.driftWatch).toMatchObject({ enabled: true });
    expect((await load(run)).approvedModel.supersededAt).toBeUndefined();
  });

  it("migration 040 labels old decisions and alerts, and keeps only the newest approval per scenario", async () => {
    const old = await decide(docQaMatch, "openai/gpt-a");
    await approve(old._id);
    const newer = await decide(docQaMatch, "openai/gpt-b");
    await approve(newer._id);
    // Data from before phase 4: no scenario on decisions or alerts, nothing replaced, watch on the old one.
    await db.collection("benchmarks").updateMany(
      {},
      { $unset: { scenarioId: "", "approvedModel.supersededAt": "", "approvedModel.supersededBy": "" } },
    );
    await db.collection("benchmarks").updateOne({ _id: old._id }, { $set: { driftWatch: { enabled: true, enabledAt: new Date() } } });
    await db.collection("driftAlerts").insertOne({ organizationId: orgId, benchmarkId: old._id, type: "pricing" });

    await migration040ApprovalPerScenario.up(db);

    const oldAfter = await load(old._id);
    const newerAfter = await load(newer._id);
    expect(oldAfter.scenarioId).toBe("DOC_QA");
    expect(oldAfter.approvedModel.supersededBy.benchmarkId).toBe(newer._id.toString());
    expect(oldAfter.driftWatch).toBeUndefined();
    expect(newerAfter.approvedModel.supersededAt).toBeUndefined();
    expect(newerAfter.driftWatch).toMatchObject({ enabled: true, functionalRecheck: false });
    expect((await db.collection("driftAlerts").findOne({ benchmarkId: old._id }))?.scenarioId).toBe("DOC_QA");

    // Running it again changes nothing.
    await migration040ApprovalPerScenario.up(db);
    expect((await load(newer._id)).approvedModel.supersededAt).toBeUndefined();
  });
});
