import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type Db, MongoClient, ObjectId } from "mongodb";
import { startTestMongo, testDbName, type TestMongo } from "../../../../../test/helpers/mongodb";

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
const { DecisionHistoryService } = await import("./decision-history.service");
const { DecisionCommentService, DecisionCommentError } = await import("./decision-comments");
const { buildDecisionBrief, decisionBriefToMarkdown } = await import("./decision-brief");
const { getApprovalSettings, parseApprovalSettings, saveApprovalSettings, DEFAULT_APPROVAL_SETTINGS } = await import("./approval-settings");

const REASON = "Internal summarising tool, low risk; deadline before a dataset exists.";

describe("decision approval workflow", () => {
  let server: TestMongo;
  let client: MongoClient;
  let db: Db;
  const orgId = new ObjectId();
  const teamId = new ObjectId();
  const projectId = new ObjectId();
  const matchId = new ObjectId();
  const proposer = { actorId: new ObjectId(), headers: new Headers() };
  const approver = { actorId: new ObjectId(), headers: new Headers() };
  const secondApprover = { actorId: new ObjectId(), headers: new Headers() };
  const outsider = new ObjectId();

  beforeAll(async () => {
    server = await startTestMongo();
    client = new MongoClient(server.getUri());
    await client.connect();
    db = client.db(testDbName("decision-approval-workflow"));
  }, 60_000);

  afterAll(async () => {
    await client?.close();
    await server?.stop();
  });

  beforeEach(async () => {
    await db.dropDatabase();
    const now = new Date();
    await db.collection("organizations").insertOne({ _id: orgId, name: "Acme", plan: "growth", settings: { governance: { approval: { requireApproval: true } } } });
    await db.collection("projects").insertOne({ _id: projectId, organizationId: orgId, teamId, name: "Support bot", createdBy: proposer.actorId, createdAt: now, updatedAt: now });
    const approve = new ObjectId();
    const adminRole = new ObjectId();
    await db.collection("permissions").insertOne({ _id: approve, key: "benchmark.approve" });
    await db.collection("rolePermissions").insertOne({ roleId: adminRole, permissionId: approve });
    await db.collection("memberships").insertMany([
      { organizationId: orgId, userId: approver.actorId, roleId: adminRole, teamId: null, status: "active" },
      { organizationId: orgId, userId: secondApprover.actorId, roleId: adminRole, teamId: null, status: "active" },
      { organizationId: orgId, userId: proposer.actorId, roleId: new ObjectId(), teamId, status: "active" },
    ]);
    await db.collection("users").insertMany([
      { _id: proposer.actorId, name: "Pat Proposer", email: "pat@acme.test" },
      { _id: approver.actorId, name: "Avery Approver", email: "avery@acme.test" },
      { _id: secondApprover.actorId, name: "Sam Second", email: "sam@acme.test" },
      { _id: outsider, name: "Olive Outsider", email: "olive@else.test" },
    ]);
    await db.collection("quickCompares").insertOne({
      _id: matchId,
      organizationId: orgId,
      teamId,
      projectId: projectId,
      prompt: "Summarise this ticket",
      status: "completed",
      models: [{ inferenceId: "openai/gpt-x", displayName: "GPT X", providerSlug: "openai", rank: 1, finalScore: 1 }],
      outputs: [],
      createdAt: now,
      updatedAt: now,
    });
  });

  async function propose(ctx = proposer) {
    return new BenchmarkService(db, orgId).proposeWithoutBenchmark(
      { projectId, quickCompareId: matchId, inferenceId: "openai/gpt-x", reason: REASON },
      ctx,
    );
  }

  const notified = async (eventType: string) =>
    (await db.collection("notifications").find({ eventType }).toArray()).map((row) => row.userId.toString()).sort();

  it("sends a proposal back for changes, takes a resubmission, then approves it, recording each step", async () => {
    const service = new BenchmarkService(db, orgId);
    const record = await propose();

    await expect(service.reviewRecommendation(record._id, { decision: "request_changes" }, approver)).rejects.toThrow(/what should change/);
    const { benchmark: sentBack } = await service.reviewRecommendation(
      record._id,
      { decision: "request_changes", note: "Say which tickets you tried it on." },
      approver,
    );
    expect(sentBack.recommendation).toMatchObject({ status: "changes_requested", reviewNote: "Say which tickets you tried it on." });
    expect(sentBack.approvedModel).toBeUndefined();
    expect(await notified("benchmark.decision.changes_requested")).toEqual([proposer.actorId.toString()]);

    // Only the proposer may resubmit, and only with a reason long enough for a no-benchmark decision.
    await expect(service.resubmitRecommendation(record._id, { reason: "x".repeat(30) }, approver)).rejects.toThrow(/Only the person who submitted/);
    await expect(service.resubmitRecommendation(record._id, { reason: "tried more" }, proposer)).rejects.toThrow(/at least 20/);
    const updatedReason = `${REASON} Tried on the 40 tickets from last week's queue.`;
    const resubmitted = await service.resubmitRecommendation(record._id, { reason: updatedReason }, proposer);
    expect(resubmitted.recommendation).toMatchObject({ status: "proposed", reason: updatedReason, withoutBenchmark: { reason: updatedReason } });
    expect(resubmitted.recommendation?.reviewNote).toBeUndefined();
    // Approvers hear about it again (two proposals → two notifications each).
    expect((await notified("benchmark.decision.proposed")).filter((id) => id === approver.actorId.toString())).toHaveLength(2);

    const { benchmark } = await service.reviewRecommendation(record._id, { decision: "approve", note: "Thanks" }, approver);
    expect(benchmark.approvedModel?.withoutBenchmark?.reason).toBe(updatedReason);
    expect(benchmark.recommendation?.history?.map((event) => event.status)).toEqual([
      "proposed",
      "changes_requested",
      "proposed",
      "approved",
    ]);

    const actions = (await db.collection("auditLogs").find({ resourceId: record._id }).sort({ timestamp: 1 }).toArray()).map((e) => e.action);
    expect(actions).toEqual([
      "benchmark.recommendation.submit",
      "benchmark.recommendation.request_changes",
      "benchmark.recommendation.resubmit",
      "benchmark.recommendation.approve",
    ]);

    const detail = await new DecisionHistoryService(db, orgId).getDecisionDetail(record._id);
    const decisionEvents = detail!.timeline.filter((event) => event.type === "decision");
    expect(decisionEvents.map((event) => [event.label, event.actorName, event.note ?? null])).toEqual([
      ["Submitted for approval", "Pat Proposer", REASON],
      ["Changes requested", "Avery Approver", "Say which tickets you tried it on."],
      ["Resubmitted for approval", "Pat Proposer", updatedReason],
      ["Approved", "Avery Approver", "Thanks"],
    ]);
    // The audit-trail copies of the same steps aren't shown twice.
    expect(detail!.timeline.some((event) => event.action === "benchmark.recommendation.approve")).toBe(false);
  });

  it("lets only the proposer withdraw an open decision, and tells the approvers", async () => {
    const service = new BenchmarkService(db, orgId);
    const record = await propose();
    await expect(service.withdrawRecommendation(record._id, {}, approver)).rejects.toThrow(/Only the person who submitted/);
    const withdrawn = await service.withdrawRecommendation(record._id, { note: "Going with a benchmark instead" }, proposer);
    expect(withdrawn.recommendation).toMatchObject({ status: "withdrawn" });
    expect(await notified("benchmark.decision.withdrawn")).toEqual([approver.actorId.toString(), secondApprover.actorId.toString()].sort());
    await expect(service.reviewRecommendation(record._id, { decision: "approve" }, approver)).rejects.toThrow(/no model decision waiting/);
    await expect(service.withdrawRecommendation(record._id, {}, proposer)).rejects.toThrow(/withdrawn/);
  });

  it("follows the org's approval settings: named approvers and self-approval", async () => {
    const service = new BenchmarkService(db, orgId);
    // Named approvers: only Sam may approve, and only Sam is asked to.
    await saveApprovalSettings(db, orgId, { ...DEFAULT_APPROVAL_SETTINGS, requireApproval: true, approverMode: "members", approverIds: [secondApprover.actorId] });
    const named = await propose();
    expect(await notified("benchmark.decision.proposed")).toEqual([secondApprover.actorId.toString()]);
    await expect(service.reviewRecommendation(named._id, { decision: "approve" }, approver)).rejects.toMatchObject({ code: "NOT_APPROVER" });
    await service.reviewRecommendation(named._id, { decision: "approve" }, secondApprover);

    // Self-approval allowed: an approver may approve their own proposal; it's logged as such.
    await saveApprovalSettings(db, orgId, { ...DEFAULT_APPROVAL_SETTINGS, requireApproval: true, allowSelfApproval: true });
    const own = await propose(approver);
    expect(own.recommendation?.status).toBe("proposed");
    await service.reviewRecommendation(own._id, { decision: "approve" }, approver);
    const selfAudit = await db.collection("auditLogs").findOne({ resourceId: own._id, action: "benchmark.recommendation.approve" });
    expect(selfAudit?.after).toMatchObject({ selfApproved: true });
  });

  it("lets members finalize their own choice unless the org requires approvals", async () => {
    const service = new BenchmarkService(db, orgId);
    // An organization that turned approvals on keeps them.
    expect((await getApprovalSettings(db, orgId)).requireApproval).toBe(true);
    const waiting = await propose();
    expect(waiting.recommendation?.status).toBe("proposed");

    // Nothing saved: approvals are off, and a member without approval rights finalizes at once.
    await db.collection("organizations").updateOne({ _id: orgId }, { $set: { settings: {} } });
    expect(await getApprovalSettings(db, orgId)).toEqual(DEFAULT_APPROVAL_SETTINGS);
    const before = (await notified("benchmark.decision.proposed")).length;
    const own = await propose();
    expect(own.recommendation).toMatchObject({ status: "approved", reason: REASON });
    expect(own.approvedModel?.approvedBy?.toString()).toBe(proposer.actorId.toString());
    expect(await notified("benchmark.decision.proposed")).toHaveLength(before);
    const audit = await db.collection("auditLogs").findOne({ resourceId: own._id, action: "benchmark.recommendation.approve" });
    expect(audit?.after).toMatchObject({ selfApproved: true });
    const detail = await new DecisionHistoryService(db, orgId).getDecisionDetail(own._id);
    expect(detail!.timeline.filter((event) => event.type === "decision").map((event) => event.label)).toEqual(["Chosen", "Self-approved"]);

    // The written reason stays required.
    await expect(
      service.proposeWithoutBenchmark({ projectId, quickCompareId: matchId, inferenceId: "openai/gpt-x", reason: "" }, proposer),
    ).rejects.toThrow(/at least 20/);

    // A choice still waiting from before can be finalized by its proposer only.
    await expect(service.reviewRecommendation(waiting._id, { decision: "reject", note: "no" }, proposer)).rejects.toMatchObject({ code: "SELF_APPROVAL" });
    const { benchmark } = await service.reviewRecommendation(waiting._id, { decision: "approve" }, proposer);
    expect(benchmark.recommendation?.status).toBe("approved");
  });

  it("validates approval settings", async () => {
    expect(await parseApprovalSettings(db, orgId, { approverMode: "everyone" })).toEqual({ error: 'approverMode must be "role" or "members"' });
    expect(await parseApprovalSettings(db, orgId, { approverMode: "members", approverIds: [] })).toMatchObject({ error: expect.stringMatching(/at least one/) });
    expect(await parseApprovalSettings(db, orgId, { approverMode: "members", approverIds: [proposer.actorId.toString()] })).toMatchObject({
      error: expect.stringMatching(/role that can approve/),
    });
    expect(await parseApprovalSettings(db, orgId, { requireApproval: "no" })).toEqual({ error: "requireApproval must be true or false" });
    expect(
      await parseApprovalSettings(db, orgId, { approverMode: "role", approverIds: [approver.actorId.toString()], allowSelfApproval: true }),
    ).toEqual({ approverMode: "role", approverIds: [], allowSelfApproval: true, requireApproval: true });
  });

  it("keeps threaded comments: replies, resolve and reopen, edit history, deletion, and mentions", async () => {
    const record = await propose();
    const comments = new DecisionCommentService(db, orgId);
    const thread = await comments.post(
      record._id,
      { body: "@Avery Approver can you check the cost?", mentions: [approver.actorId.toString(), outsider.toString(), proposer.actorId.toString()] },
      proposer,
    );
    // Mentions keep only org members other than the author, and notify them.
    expect(thread.mentions.map(String)).toEqual([approver.actorId.toString()]);
    expect(await notified("decision.comment.mentioned")).toEqual([approver.actorId.toString()]);

    const reply = await comments.post(record._id, { body: "Looks fine", parentId: thread._id.toString() }, approver);
    const nested = await comments.post(record._id, { body: "Thanks", parentId: reply._id.toString() }, proposer);
    expect(nested.parentId?.toString()).toBe(thread._id.toString());

    expect((await comments.list(record._id)).unresolved).toBe(1);
    await comments.setResolved(record._id, thread._id, true, approver);
    expect((await comments.list(record._id)).unresolved).toBe(0);
    await expect(comments.setResolved(record._id, reply._id, true, approver)).rejects.toThrow(/thread/);
    // Replying to a resolved thread reopens it.
    await comments.post(record._id, { body: "One more thing" , parentId: thread._id.toString() }, approver);
    expect((await comments.list(record._id)).unresolved).toBe(1);

    await expect(comments.edit(record._id, thread._id, { body: "hijack" }, approver)).rejects.toBeInstanceOf(DecisionCommentError);
    await comments.edit(record._id, thread._id, { body: "Can someone check the cost?" }, proposer);
    await comments.remove(record._id, reply._id, approver);
    const { comments: listed } = await comments.list(record._id);
    const edited = listed.find((c) => c.id === thread._id.toString())!;
    expect(edited).toMatchObject({ body: "Can someone check the cost?", edited: true, mentions: [] });
    expect(edited.edits.map((e) => e.body)).toEqual(["@Avery Approver can you check the cost?"]);
    expect(listed.find((c) => c.id === reply._id.toString())).toMatchObject({ deleted: true, body: "" });
    expect(await db.collection("auditLogs").countDocuments({ action: "decision.comment" })).toBe(7);

    await expect(comments.post(record._id, { body: "   " }, proposer)).rejects.toThrow(/Write a comment/);
    await expect(comments.post(new ObjectId(), { body: "hi" }, proposer)).rejects.toThrow(/Decision not found/);
  });

  it("builds a brief from stored records, as JSON and Markdown", async () => {
    const service = new BenchmarkService(db, orgId);
    const record = await propose();
    await service.reviewRecommendation(record._id, { decision: "approve", note: "Low risk | ok" }, approver);
    await new DecisionCommentService(db, orgId).post(record._id, { body: "Revisit in Q2" }, approver);

    const at = new Date("2026-12-01T10:00:00Z");
    const brief = (await buildDecisionBrief(db, orgId, record._id, at))!;
    expect(brief).toMatchObject({
      generatedAt: at.toISOString(),
      decision: { status: "approved", project: "Support bot", withoutBenchmark: true },
      model: { name: "GPT X", tier: "manual" },
      proposal: { proposedBy: "Pat Proposer", reviewedBy: "Avery Approver", reviewNote: "Low risk | ok" },
      evidence: { noBenchmarkReason: REASON, results: [], datasetDetails: null },
      discussion: { threads: 1, unresolved: 1 },
      candidates: [],
      drift: { watching: false, since: null },
    });
    expect(brief.timeline.map((event) => event.event)).toContain("Approved");

    const md = decisionBriefToMarkdown(brief);
    expect(md).toContain("# Model decision brief: Support bot");
    expect(md).toContain("Generated 2026-12-01T10:00:00.000Z");
    expect(md).toContain("- **Status:** Approved");
    expect(md).toContain("- **Model:** GPT X (chosen without a dataset test)");
    expect(md).toContain(`> ${REASON}`);
    expect(md).toContain("Approved (Avery Approver)");
    expect(md).toContain("1 of 1 comment thread is unresolved.");
    expect(md).toContain("- **Drift watch:** off");

    expect(await buildDecisionBrief(db, orgId, new ObjectId())).toBeNull();
  });
});
