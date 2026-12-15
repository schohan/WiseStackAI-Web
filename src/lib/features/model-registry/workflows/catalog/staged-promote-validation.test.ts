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
  leaderboardScores: {},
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

  it("accepts a transcription model without a token context window", () => {
    const result = validateStagedForPromotion(
      {
        ...validStaged,
        identifier: "whisper-large-v3",
        displayName: "Whisper Large V3",
        capabilities: ["Speech-to-text", "Structured outputs"],
        contextWindow: 0,
      },
      provider,
    );
    expect(result).toEqual({ ok: true, inferenceId: "openai/whisper-large-v3" });
  });

  it("still requires a token context window when the model supports chat", () => {
    const result = validateStagedForPromotion(
      { ...validStaged, capabilities: ["Speech-to-text", "Chat"], contextWindow: 0 },
      provider,
    );
    expect(result).toMatchObject({ ok: false, code: "INVALID_CONTEXT_WINDOW" });
  });

  it("accepts a video model that has no token context window", () => {
    const result = validateStagedForPromotion(
      {
        ...validStaged,
        identifier: "veo-3.1",
        displayName: "Veo 3.1",
        capabilities: ["Text-to-video", "Image-to-video"],
        contextWindow: 0,
        pricing: { input1kTokens: 0, output1kTokens: 0, currency: "USD" },
        artificialAnalysis: {
          modelSlug: "google/veo-3.1",
          modelId: "google/veo-3.1",
          name: "Veo 3.1",
          inputModalities: ["text", "image"],
          outputModalities: ["video"],
          pricing: {},
          evaluations: {},
        },
      },
      provider,
    );
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.inferenceId).toBe("google/veo-3.1");
  });

  it("accepts a decision model that reports a zero token context window", () => {
    const result = validateStagedForPromotion(
      {
        ...validStaged,
        identifier: "span-01",
        displayName: "Respan: Span-01",
        capabilities: ["Structured outputs"],
        contextWindow: 0,
        artificialAnalysis: {
          modelSlug: "respan/span-01",
          modelId: "respan/span-01",
          name: "Respan: Span-01",
          inputModalities: ["text"],
          outputModalities: ["decisions"],
          pricing: {},
          evaluations: {},
        },
      },
      provider,
    );
    expect(result).toEqual({ ok: true, inferenceId: "respan/span-01" });
  });

  it("still requires a context window for structured outputs alone", () => {
    const result = validateStagedForPromotion(
      { ...validStaged, capabilities: ["Structured outputs"], contextWindow: 0 },
      provider,
    );
    expect(result).toMatchObject({ ok: false, code: "INVALID_CONTEXT_WINDOW" });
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
