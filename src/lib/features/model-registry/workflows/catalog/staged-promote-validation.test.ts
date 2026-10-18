import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import type { ModelDocument, ProviderDocument } from "./model-registry.schema";
import { validateStagedForPromotion } from "./staged-promote-validation";

const provider: ProviderDocument = {
  _id: new ObjectId(),
  name: "OpenAI",
  slug: "openai",
  regions: [],
  dataProcessingLocations: [],
  complianceCertifications: [],
  status: "active",
  createdAt: new Date(),
  updatedAt: new Date(),
};

const validStaged: ModelDocument = {
  _id: new ObjectId(),
  providerId: provider._id,
  identifier: "gpt-4o",
  displayName: "GPT-4o",
  capabilities: ["chat"],
  contextWindow: 128_000,
  pricing: { input1kTokens: 0.0025, output1kTokens: 0.01, currency: "USD" },
  benchmarks: {},
  deploymentOptions: ["api"],
  compliance: { hipaa: false, gdpr: false, soc2: false, dataResidency: [] },
  status: "active",
  dataQuality: "complete",
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("validateStagedForPromotion", () => {
  it("accepts a valid staged model", () => {
    const result = validateStagedForPromotion(validStaged, provider);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.inferenceId).toBe("openai/gpt-4o");
    }
  });

  it("rejects missing provider", () => {
    const result = validateStagedForPromotion(validStaged, null);
    expect(result).toEqual({
      ok: false,
      code: "MISSING_PROVIDER",
      message: "Provider not found",
    });
  });

  it("rejects empty display name", () => {
    const result = validateStagedForPromotion(
      { ...validStaged, displayName: "  " },
      provider,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("MISSING_REQUIRED_FIELDS");
  });

  it("rejects invalid context window", () => {
    const result = validateStagedForPromotion(
      { ...validStaged, contextWindow: 0 },
      provider,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_CONTEXT_WINDOW");
  });

  it("rejects invalid pricing", () => {
    const result = validateStagedForPromotion(
      {
        ...validStaged,
        pricing: { input1kTokens: NaN, output1kTokens: 0.01, currency: "USD" },
      },
      provider,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("INVALID_PRICING");
  });
});
