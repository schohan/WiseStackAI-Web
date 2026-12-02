import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";
import { CompliancePolicyRepository } from "../../../lib/modules/compliance/compliance.repository";
import { ComplianceService } from "../../../lib/modules/compliance/compliance.service";
import { CompliancePolicyViolationError } from "../../../lib/modules/compliance/compliance.schema";
import { BenchmarkService } from "../../../lib/features/benchmarks/workflows/runs/benchmark.service";
import { BENCHMARKS_COLLECTION } from "../../../lib/features/benchmarks/workflows/runs/benchmark.schema";

let db: Db;
beforeAll(async () => { db = await setupTestDb(); });
afterAll(async () => { await teardownTestDb(); });
beforeEach(async () => { await clearTestDb(); });

describe("Compliance Policy Engine", () => {
  it("never reads, updates, or deletes another organization's policy", async () => {
    const orgA = new ObjectId();
    const orgB = new ObjectId();
    const actor = new ObjectId();
    const repoA = new CompliancePolicyRepository(db, orgA);
    const repoB = new CompliancePolicyRepository(db, orgB);
    const input = {
      name: "Policy",
      frameworks: ["HIPAA"] as const,
      allowedRegions: [],
      deniedRegions: [],
      allowedProviders: [],
      deniedProviders: [],
      status: "active" as const,
    };
    const created = await repoA.create({ ...input, frameworks: [...input.frameworks] }, actor);

    expect(await repoB.findById(created._id)).toBeNull();
    expect(await repoB.update(created._id, { name: "Hijacked" }, actor)).toBeNull();
    expect(await repoB.delete(created._id)).toBe(false);
    expect((await repoA.findById(created._id))?.name).toBe("Policy");
  });

  it("validates overlapping rules and records policy changes with the actor", async () => {
    const orgId = new ObjectId();
    const actorId = new ObjectId();
    const ctx = { actorId, headers: new Headers() };
    const service = new ComplianceService(db, orgId);

    await expect(service.createPolicy({
      name: "Invalid regions", allowedRegions: ["EU-WEST-1"], deniedRegions: [" eu-west-1 "],
    }, ctx)).rejects.toThrow("A region cannot be both allowed and denied");
    await expect(service.listPolicies()).resolves.toEqual([]);

    const policy = await service.createPolicy({ name: "EU", allowedRegions: [" EU-WEST-1 "] }, ctx);
    expect(policy.allowedRegions).toEqual(["eu-west-1"]);
    await service.updatePolicy(policy._id, { name: "EU", status: "inactive" }, ctx);
    await service.deletePolicy(policy._id, ctx);

    const events = await db.collection("auditLogs").find({ organizationId: orgId }).toArray();
    expect(events.map((event) => event.action)).toEqual([
      "compliance.policy_create", "compliance.policy_update", "compliance.policy_delete",
    ]);
    for (const event of events) {
      expect(event).toMatchObject({ actor: { userId: actorId, type: "user" }, resourceId: policy._id });
      expect(event.timestamp).toBeInstanceOf(Date);
    }
  });
});

describe("Data Residency Filtering in benchmarks", () => {
  it("blocks a draft with unknown or denied regions and allows it after a compliant registry update", async () => {
    const orgId = new ObjectId();
    const actor = new ObjectId();
    const providerId = new ObjectId();
    const modelId = new ObjectId();
    await db.collection("organizations").insertOne({
      _id: orgId,
      name: "Governed",
      slug: "governed",
      plan: "enterprise",
      featureFlags: {},
    });
    await db.collection("providers").insertOne({
      _id: providerId,
      name: "Unknown Provider",
      slug: "unknown",
      regions: [],
      dataProcessingLocations: [],
      complianceCertifications: [],
      status: "active",
    });
    await db.collection("stagedModels").insertOne({
      _id: modelId,
      providerId,
      identifier: "unknown/model",
      displayName: "Unknown Model",
      compliance: { hipaa: true, gdpr: true, soc2: true, dataResidency: [] },
      status: "active",
    });
    await new CompliancePolicyRepository(db, orgId).create({
      name: "EU residency",
      frameworks: ["GDPR"],
      allowedRegions: ["eu-west-1"],
      deniedRegions: ["us-east-1"],
      allowedProviders: [],
      deniedProviders: [],
      status: "active",
    }, actor);

    const service = new BenchmarkService(db, orgId);
    const input = { name: "Governed draft", teamId: new ObjectId().toString(), draft: true, modelIds: [String(modelId)] };
    const ctx = { actorId: actor, headers: new Headers() };

    await expect(service.createBenchmark(input, ctx)).rejects.toBeInstanceOf(CompliancePolicyViolationError);
    await db.collection("stagedModels").updateOne({ _id: modelId }, {
      $set: { "compliance.dataResidency": ["us-east-1"] },
    });
    await expect(service.createBenchmark(input, ctx)).rejects.toBeInstanceOf(CompliancePolicyViolationError);
    expect(await db.collection(BENCHMARKS_COLLECTION).countDocuments()).toBe(0);

    await db.collection("stagedModels").updateOne({ _id: modelId }, {
      $set: { "compliance.dataResidency": ["eu-west-1"] },
    });
    await expect(service.createBenchmark(input, ctx)).resolves.toMatchObject({ modelIds: [modelId], status: "draft" });
  });
});

describe("Compliance Dashboard", () => {
  it("returns an empty posture when the organization has no approved models", async () => {
    await expect(new ComplianceService(db, new ObjectId()).getPosture()).resolves.toMatchObject({
      counts: { compliant: 0, noncompliant: 0, manualReview: 0 }, approvedModels: [],
    });
  });

  it("uses the latest approved model per project, flags missing models and refreshes against current policy and registry", async () => {
    const orgId = new ObjectId();
    const projectId = new ObjectId();
    const modelId = new ObjectId();
    const missingModelId = new ObjectId();
    const providerId = new ObjectId();
    const older = new Date("2025-01-01");
    const newer = new Date("2025-01-02");
    await db.collection("organizations").insertOne({ _id: orgId, plan: "enterprise", featureFlags: {} });
    await db.collection("stagedModels").insertOne({
      _id: modelId, providerId, displayName: "Current model", status: "active", updatedAt: newer,
      compliance: { dataResidency: ["eu-west-1"] },
    });
    const current = new ObjectId();
    const missing = new ObjectId();
    await db.collection(BENCHMARKS_COLLECTION).insertMany([
      { organizationId: orgId, projectId, updatedAt: older, approvedModel: { modelId: String(missingModelId) } },
      { _id: current, organizationId: orgId, projectId, updatedAt: newer, approvedModel: { modelId: String(modelId) } },
      { _id: missing, organizationId: orgId, updatedAt: older, approvedModel: { modelId: String(missingModelId) } },
      { organizationId: new ObjectId(), updatedAt: newer, approvedModel: { modelId: String(modelId) } },
    ]);
    const service = new ComplianceService(db, orgId);
    const ctx = { actorId: new ObjectId(), headers: new Headers() };
    await service.createPolicy({ name: "EU only", allowedRegions: ["eu-west-1"] }, ctx);

    await expect(service.getPosture()).resolves.toMatchObject({
      counts: { compliant: 1, noncompliant: 0, manualReview: 1 },
      approvedModels: [
        { benchmarkId: String(current), modelName: "Current model", policyEvaluation: { decision: "compliant" } },
        { benchmarkId: String(missing), policyEvaluation: { decision: "manual_review", reasons: ["ApprovedModel is missing from the current registry"] } },
      ],
    });

    await service.createPolicy({ name: "Deny US", deniedRegions: ["us-east-1"] }, ctx);
    await db.collection("stagedModels").updateOne({ _id: modelId }, {
      $set: { "compliance.dataResidency": ["eu-west-1", "us-east-1"] },
    });
    await expect(service.getPosture()).resolves.toMatchObject({
      counts: { compliant: 0, noncompliant: 1, manualReview: 1 },
      approvedModels: [
        { policyEvaluation: { decision: "noncompliant", reasons: expect.arrayContaining([
          "A processing region is not allowlisted", "A processing region is denied",
        ]) } },
        { policyEvaluation: { decision: "manual_review" } },
      ],
    });
  });
});
