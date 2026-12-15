import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import type { ModelDocument, ProviderDocument } from "./model-registry.schema";
import {
  buildInferencePayloadFromStaged,
  buildInferenceUpdatePatch,
  diffInferenceDocuments,
  resolveInferenceId,
} from "./staged-to-inference";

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

const staged: ModelDocument = {
  _id: new ObjectId(),
  providerId: provider._id,
  identifier: "gpt-4o",
  displayName: "GPT-4o",
  capabilities: ["chat", "vision"],
  contextWindow: 128_000,
  pricing: { input1kTokens: 0.0025, output1kTokens: 0.01, currency: "USD" },
  leaderboardScores: { mmlu: 88.7 },
  deploymentOptions: ["api"],
  compliance: { hipaa: true, gdpr: true, soc2: true, dataResidency: ["US"] },
  status: "active",
  dataQuality: "complete",
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("staged-to-inference", () => {
  it("resolves inference id from provider slug and identifier", () => {
    expect(resolveInferenceId(staged, provider)).toBe("openai/gpt-4o");
  });

  it("prefers artificialAnalysis slug when it includes a slash", () => {
    const withAa = {
      ...staged,
      artificialAnalysis: { modelSlug: "anthropic/claude-opus-4.7" },
    } as ModelDocument;
    expect(resolveInferenceId(withAa, provider)).toBe("anthropic/claude-opus-4.7");
  });

  it("builds an inference payload from staged model fields", () => {
    const inferenceId = "openai/gpt-4o";
    const payload = buildInferencePayloadFromStaged(staged, provider, inferenceId);
    expect(payload.id).toBe(inferenceId);
    expect(payload.name).toBe("GPT-4o");
    expect(payload.context_length).toBe(128_000);
    expect(payload.pricing).toEqual({
      input1kTokens: 0.0025,
      output1kTokens: 0.01,
      currency: "USD",
    });
    expect(payload.stagedModelId).toBe(staged._id.toString());
  });

  it("requires review for endpoint changes but ignores refresh timestamps", () => {
    const endpoints = [{ providerName: "Amazon Bedrock", tag: "amazon-bedrock" }];
    const live = { openRouter: { endpoints, endpointsFetchedAt: new Date(0) } };
    const refreshed = { openRouter: { endpoints, endpointsFetchedAt: new Date(1000) } };

    expect(diffInferenceDocuments(live, refreshed)).toEqual([]);
    expect(diffInferenceDocuments(live, { openRouter: { ...refreshed.openRouter, endpoints: [] } }))
      .toMatchObject([{ path: "openRouter" }]);
  });

  it("diffs inference documents and builds a partial update patch", () => {
    const existing = {
      id: "openai/gpt-4o",
      name: "GPT-4o",
      context_length: 128_000,
      pricing: { input1kTokens: 0.0025, output1kTokens: 0.01, currency: "USD" },
      status: "active",
    };
    const proposed = {
      ...existing,
      name: "GPT-4o (updated)",
      leaderboardScores: { mmlu: 90 },
    };

    const changes = diffInferenceDocuments(existing, proposed);
    expect(changes).toHaveLength(2);
    expect(changes.map((c) => c.path).sort()).toEqual(["leaderboardScores", "name"]);

    const patch = buildInferenceUpdatePatch(existing, proposed);
    expect(patch).toEqual({
      name: "GPT-4o (updated)",
      leaderboardScores: { mmlu: 90 },
    });
  });
});
