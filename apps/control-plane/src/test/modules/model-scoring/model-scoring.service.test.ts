import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { ObjectId, type Db } from "mongodb";
import {
  setupTestDb,
  teardownTestDb,
  clearTestDb,
} from "../../helpers/mongodb.js";
import { ModelScoringService } from "../../../lib/features/model-scoring/workflows/scoring/model-scoring.service.js";
import { INFERENCE_MODELS_COLLECTION } from "../../../lib/features/model-registry/workflows/catalog/inference-model.schema.js";
import { scoringSubjectFromInferenceDoc } from "../../../lib/features/model-scoring/workflows/scoring/model-scoring.extract.js";

let db: Db;

function actor() {
  return {
    userId: new ObjectId(),
    headers: new Headers({ "user-agent": "vitest" }),
  };
}

function inferenceDoc(partial: Record<string, unknown>) {
  return {
    _id: new ObjectId(),
    status: "active",
    capabilities: ["Chat", "Text-to-text"],
    context_length: 128_000,
    pricing: { input1kTokens: 0.01, output1kTokens: 0.02, currency: "USD" },
    leaderboardScores: {
      mmluPro: 70,
      gpqa: 70,
      ifBench: 70,
      artificialAnalysisIntelligenceIndex: 70,
    },
    releasedAt: new Date("2025-01-01T00:00:00Z"),
    ...partial,
  };
}

beforeAll(async () => {
  db = await setupTestDb();
});

afterAll(async () => {
  await teardownTestDb();
});

beforeEach(async () => {
  await clearTestDb();
});

describe("scoringSubjectFromInferenceDoc", () => {
  it("extracts cost, context, capabilities, and boost", () => {
    const doc = inferenceDoc({
      id: "acme/extract",
      name: "Extract",
      providerSlug: "acme",
      scoring: { manualBoost: 12 },
    });
    const subject = scoringSubjectFromInferenceDoc(doc as never);
    expect(subject?.inferenceId).toBe("acme/extract");
    expect(subject?.costPer1k).toBeCloseTo(0.03);
    expect(subject?.contextWindow).toBe(128_000);
    expect(subject?.manualBoost).toBe(12);
    expect(subject?.capabilities).toEqual(
      expect.arrayContaining(["Chat", "Text-to-text"]),
    );
  });

  it("ignores OpenRouter latest-resolution aliases", () => {
    const subject = scoringSubjectFromInferenceDoc(
      inferenceDoc({
        id: "~openai/gpt-latest",
        name: "GPT Latest",
        providerSlug: "~openai",
      }) as never,
    );
    expect(subject).toBeNull();
  });
});

describe("ModelScoringService", () => {
  it("previews top N and lets manualBoost pin a model to rank 1", async () => {
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany([
      inferenceDoc({
        id: "acme/weak",
        name: "Weak",
        providerSlug: "acme",
        pricing: { input1kTokens: 0.05, output1kTokens: 0.05, currency: "USD" },
        leaderboardScores: { mmluPro: 20, artificialAnalysisIntelligenceIndex: 20 },
        context_length: 8_000,
      }),
      inferenceDoc({
        id: "acme/strong",
        name: "Strong",
        providerSlug: "acme",
        pricing: { input1kTokens: 0.001, output1kTokens: 0.001, currency: "USD" },
        leaderboardScores: {
          mmluPro: 95,
          gpqa: 95,
          ifBench: 95,
          artificialAnalysisIntelligenceIndex: 95,
        },
        context_length: 200_000,
        releasedAt: new Date("2026-01-01T00:00:00Z"),
      }),
      inferenceDoc({
        id: "other/speech",
        name: "Speech",
        providerSlug: "other",
        capabilities: ["Text-to-speech"],
      }),
    ]);

    const service = new ModelScoringService(db);
    const preview = await service.previewTopN({
      categoryId: "text-generation",
      topN: 10,
    });
    expect(preview.totalMatching).toBe(2);
    expect(preview.models[0]?.inferenceId).toBe("acme/strong");
    expect(preview.models.some((m) => m.inferenceId === "other/speech")).toBe(
      false,
    );

    await service.setManualBoost("acme/weak", 100, actor());
    const pinned = await service.previewTopN({
      categoryId: "text-generation",
      topN: 10,
    });
    expect(pinned.models[0]?.inferenceId).toBe("acme/weak");
    expect(pinned.models[0]?.manualBoost).toBe(100);
  });

  it("filters preview by provider", async () => {
    await db.collection(INFERENCE_MODELS_COLLECTION).insertMany([
      inferenceDoc({ id: "openai/a", providerSlug: "openai", name: "A" }),
      inferenceDoc({ id: "anthropic/b", providerSlug: "anthropic", name: "B" }),
    ]);
    const service = new ModelScoringService(db);
    const preview = await service.previewTopN({
      categoryId: "text-generation",
      providerSlugs: ["openai"],
    });
    expect(preview.totalMatching).toBe(1);
    expect(preview.models[0]?.inferenceId).toBe("openai/a");
  });
});
