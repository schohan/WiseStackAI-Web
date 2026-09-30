import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { type Db, ObjectId } from "mongodb";
import { clearTestDb, setupTestDb, teardownTestDb } from "../../helpers/mongodb";
import { CompliancePolicyRepository } from "../../../lib/modules/compliance/compliance.repository";
import { ComplianceService } from "../../../lib/modules/compliance/compliance.service";
import { CompliancePolicyViolationError } from "../../../lib/modules/compliance/compliance.schema";

let db: Db;
beforeAll(async () => { db = await setupTestDb(); });
afterAll(async () => { await teardownTestDb(); });
beforeEach(async () => { await clearTestDb(); });

describe("CompliancePolicyRepository tenant isolation", () => {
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

  it("blocks manual-review candidates when an enterprise policy is active", async () => {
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
      deniedRegions: [],
      allowedProviders: [],
      deniedProviders: [],
      status: "active",
    }, actor);

    await expect(
      new ComplianceService(db, orgId).assertModelsAllowed([modelId.toString()]),
    ).rejects.toBeInstanceOf(CompliancePolicyViolationError);
  });
});
