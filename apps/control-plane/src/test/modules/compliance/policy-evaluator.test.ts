import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { evaluateModelCompliance } from "../../../lib/modules/compliance/policy-evaluator";
import type { CompliancePolicyDocument } from "../../../lib/modules/compliance/compliance.schema";
import type {
  ModelDocument,
  ProviderDocument,
} from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema";

const policy = (overrides: Partial<CompliancePolicyDocument> = {}): CompliancePolicyDocument => ({
  _id: new ObjectId(),
  organizationId: new ObjectId(),
  name: "Healthcare EU",
  frameworks: ["HIPAA", "GDPR", "SOC2"],
  allowedRegions: ["eu-west-1"],
  deniedRegions: [],
  allowedProviders: ["allowed-provider"],
  deniedProviders: [],
  unknownBehavior: "manual_review",
  status: "active",
  createdBy: new ObjectId(),
  updatedBy: new ObjectId(),
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const model = (overrides: Partial<ModelDocument> = {}): ModelDocument => ({
  _id: new ObjectId(),
  providerId: new ObjectId(),
  identifier: "model",
  displayName: "Model",
  capabilities: [],
  contextWindow: 1,
  pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
  leaderboardScores: {},
  deploymentOptions: [],
  compliance: { hipaa: true, gdpr: true, soc2: true, dataResidency: ["eu-west-1"] },
  status: "active",
  dataQuality: "complete",
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

const provider = (modelValue: ModelDocument): ProviderDocument => ({
  _id: modelValue.providerId,
  name: "Allowed Provider",
  slug: "allowed-provider",
  regions: ["eu-west-1"],
  dataProcessingLocations: ["eu-west-1"],
  complianceCertifications: [],
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
});

describe("Compliance Policy Engine", () => {
  it("passes a model satisfying framework, region, and provider policy", () => {
    const candidate = model();
    expect(evaluateModelCompliance(candidate, provider(candidate), [policy()]).decision)
      .toBe("compliant");
  });

  it("denies explicit framework and provider violations", () => {
    const candidate = model({
      compliance: { hipaa: false, gdpr: true, soc2: true, dataResidency: ["eu-west-1"] },
    });
    const result = evaluateModelCompliance(candidate, {
      ...provider(candidate),
      slug: "blocked-provider",
      name: "Blocked Provider",
    }, [policy()]);
    expect(result.decision).toBe("noncompliant");
    expect(result.reasons).toContain("HIPAA is not supported");
    expect(result.reasons).toContain("Provider is not allowlisted");
  });

  it("routes unknown provider and region metadata to manual review", () => {
    const candidate = model({
      compliance: { hipaa: true, gdpr: true, soc2: true, dataResidency: [] },
    });
    const result = evaluateModelCompliance(candidate, undefined, [policy()]);
    expect(result.decision).toBe("manual_review");
    expect(result.reasons).toContain("Provider identity is unknown");
    expect(result.reasons).toContain("Processing region is unknown");
  });

  it("ignores inactive policies", () => {
    const candidate = model();
    expect(evaluateModelCompliance(candidate, undefined, [policy({ status: "inactive" })]).decision)
      .toBe("compliant");
  });
});

describe("Data Residency Filtering", () => {
  it("requires every reported processing location to match the normalized allowlist", () => {
    const candidate = model();
    const host = { ...provider(candidate), dataProcessingLocations: [" US-EAST-1 "] };
    const euOnly = policy({ allowedRegions: [" EU-WEST-1 "] });
    const bothRegions = policy({ allowedRegions: [" EU-WEST-1 ", "us-east-1"] });

    expect(evaluateModelCompliance(candidate, host, [bothRegions]).decision).toBe("compliant");
    expect(evaluateModelCompliance(candidate, host, [euOnly])).toMatchObject({
      decision: "noncompliant",
      reasons: ["A processing region is not allowlisted"],
    });
  });

  it("applies a deny rule even when a separate active policy allows the same region", () => {
    const candidate = model();
    const allow = policy();
    const deny = policy({ allowedRegions: [], deniedRegions: [" EU-WEST-1 "] });

    expect(evaluateModelCompliance(candidate, provider(candidate), [allow, deny])).toMatchObject({
      decision: "noncompliant",
      reasons: ["A processing region is denied"],
      policyIds: [allow._id, deny._id].map(String),
    });
  });
});
