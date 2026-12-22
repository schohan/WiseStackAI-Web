import { describe, expect, it } from "vitest";
import {
  leaderboardScoresFromOpenRouterModel,
  buildStagedModelUpsertFromOpenRouter,
  capabilitiesFromOpenRouterModel,
  mapOpenRouterEndpoints,
  openRouterMetaFromModel,
  pricingFromOpenRouterModel,
  providerNameFromPrefix,
  splitOpenRouterId,
} from "./openrouter-ingest";
import { hasKnownPrice } from "../../../model-registry/workflows/catalog/model-pricing";
import {
  isOpenRouterLatestAlias,
  isOpenRouterPreset,
} from "../../../model-registry/workflows/catalog/inference-model.schema";
import type { OpenRouterModel } from "./openrouter-client";
import type { OpenRouterPublicEndpoint } from "./openrouter-endpoints-client";

const SAMPLE_MODEL: OpenRouterModel = {
  id: "anthropic/claude-sonnet-4",
  name: "Claude Sonnet 4",
  context_length: 200000,
  architecture: {
    input_modalities: ["text", "image"],
    output_modalities: ["text"],
  },
  pricing: {
    prompt: "0.000003",
    completion: "0.000015",
  },
  supported_parameters: ["tools", "reasoning"],
};

const JAMBA_MODEL: OpenRouterModel = {
  id: "ai21/jamba-large-1.7",
  canonical_slug: "ai21/jamba-large-1.7",
  name: "AI21: Jamba Large 1.7",
  description: "Jamba Large 1.7 is the latest model in the Jamba open family.",
  created: 1754669020,
  context_length: 256000,
  knowledge_cutoff: "2024-08-31",
  hugging_face_id: "ai21labs/AI21-Jamba-Large-1.7",
  architecture: {
    modality: "text->text",
    input_modalities: ["text"],
    output_modalities: ["text"],
  },
  pricing: {
    prompt: "0.000002",
    completion: "0.000008",
    input_cache_read: "0.000001",
  },
  top_provider: {
    context_length: 256000,
    max_completion_tokens: 4096,
    is_moderated: false,
  },
  supported_parameters: ["tools", "response_format"],
  benchmarks: {
    artificial_analysis: {
      intelligence_index: 42.5,
      coding_index: 55.1,
    },
  },
};

describe("openrouter-ingest", () => {
  it("splits OpenRouter ids into provider prefix and model tail", () => {
    expect(splitOpenRouterId("openai/gpt-4o")).toEqual({
      providerPrefix: "openai",
      modelTail: "gpt-4o",
    });
    expect(splitOpenRouterId("invalid")).toBeNull();
  });

  it("formats provider names from slug prefixes", () => {
    expect(providerNameFromPrefix("meta-llama")).toBe("Meta Llama");
  });

  it("rejects OpenRouter latest-resolution aliases", () => {
    expect(isOpenRouterLatestAlias("~openai/gpt-latest")).toBe(true);
    expect(isOpenRouterLatestAlias("openai/gpt-4o")).toBe(false);
    expect(
      buildStagedModelUpsertFromOpenRouter({
        ...SAMPLE_MODEL,
        id: "~openai/gpt-latest",
        name: "OpenAI: GPT Latest",
      }),
    ).toBeNull();
  });

  it("rejects OpenRouter presets so @preset is not a provider", () => {
    expect(isOpenRouterPreset("@preset/basic-preset-with-web-search")).toBe(true);
    expect(isOpenRouterPreset("@Preset")).toBe(true);
    expect(isOpenRouterPreset("openai/gpt-4o")).toBe(false);
    expect(
      buildStagedModelUpsertFromOpenRouter({
        ...SAMPLE_MODEL,
        id: "@preset/basic-preset-with-web-search",
        name: "Preset: Web Analyst",
      }),
    ).toBeNull();
  });

  it("maps pricing from per-token OpenRouter rates to per-1k tokens", () => {
    const pricing = pricingFromOpenRouterModel(SAMPLE_MODEL);
    expect(pricing.currency).toBe("USD");
    expect(pricing.input1kTokens).toBeCloseTo(0.003);
    expect(pricing.output1kTokens).toBeCloseTo(0.015);
  });

  it("derives registry capabilities from modalities and supported parameters", () => {
    const caps = capabilitiesFromOpenRouterModel(SAMPLE_MODEL);
    expect(caps).toContain("Text-to-text");
    expect(caps).toContain("Chat");
    expect(caps).toContain("Vision");
    expect(caps).toContain("Function calling / Tools");
    expect(caps).toContain("Reasoning");
  });

  it("maps OpenRouter text->text models to Text-to-text plus Chat", () => {
    const caps = capabilitiesFromOpenRouterModel(JAMBA_MODEL);
    expect(caps).toContain("Text-to-text");
    expect(caps).toContain("Chat");
    expect(caps).toContain("Function calling / Tools");
    expect(caps).toContain("Structured outputs");
  });

  it("does not stamp Chat on non-text OpenRouter models", () => {
    const imageOnly: OpenRouterModel = {
      id: "black-forest-labs/flux",
      name: "FLUX",
      architecture: {
        modality: "text->image",
        input_modalities: ["text"],
        output_modalities: ["image"],
      },
    };
    const caps = capabilitiesFromOpenRouterModel(imageOnly);
    expect(caps).toContain("Text-to-image");
    expect(caps).not.toContain("Chat");
    expect(caps).not.toContain("Text-to-text");

    const embedding: OpenRouterModel = {
      id: "openai/text-embedding-3-large",
      name: "Embedding",
      architecture: {
        modality: "text->embeddings",
        input_modalities: ["text"],
        output_modalities: ["embeddings"],
      },
    };
    const embedCaps = capabilitiesFromOpenRouterModel(embedding);
    expect(embedCaps).toContain("Embedding");
    expect(embedCaps).not.toContain("Chat");
    expect(embedCaps).not.toContain("Text-to-text");
  });

  it("maps text and image video generators without a chat label", () => {
    const video: OpenRouterModel = {
      id: "google/veo-3.1",
      name: "Veo 3.1",
      context_length: 0,
      architecture: {
        modality: "text+image->video",
        input_modalities: ["text", "image"],
        output_modalities: ["video"],
      },
    };
    const caps = capabilitiesFromOpenRouterModel(video);
    expect(caps).toContain("Text-to-video");
    expect(caps).toContain("Image-to-video");
    expect(caps).not.toContain("Vision");
    expect(caps).not.toContain("Chat");
    expect(caps).not.toContain("Text-to-text");

    const payload = buildStagedModelUpsertFromOpenRouter(video);
    expect(payload?.contextWindow).toBe(0);
    expect(payload?.capabilities).toEqual(expect.arrayContaining(["Text-to-video", "Image-to-video"]));
  });

  it("maps OpenRouter benchmarks to staged benchmarks", () => {
    const leaderboardScores = leaderboardScoresFromOpenRouterModel(JAMBA_MODEL);
    expect(leaderboardScores.artificialAnalysisIntelligenceIndex).toBe(42.5);
    expect(leaderboardScores.artificialAnalysisCodingIndex).toBe(55.1);
  });

  it("builds openRouter meta with description and dates", () => {
    const meta = openRouterMetaFromModel(JAMBA_MODEL);
    expect(meta.description).toContain("Jamba Large");
    expect(meta.huggingFaceId).toBe("ai21labs/AI21-Jamba-Large-1.7");
    expect(meta.knowledgeCutoff).toBe("2024-08-31");
    expect(meta.topProvider?.maxCompletionTokens).toBe(4096);
  });

  it("builds staged upsert with description and openRouter blob", () => {
    const payload = buildStagedModelUpsertFromOpenRouter(JAMBA_MODEL);
    expect(payload?.description).toContain("Jamba");
    expect(payload?.leaderboardScores.artificialAnalysisIntelligenceIndex).toBe(42.5);
    expect(payload?.openRouter.huggingFaceId).toBe("ai21labs/AI21-Jamba-Large-1.7");
    expect(payload?.releasedAt).toBeInstanceOf(Date);
  });

  it("maps OpenRouter endpoint payloads", () => {
    const raw: OpenRouterPublicEndpoint[] = [
      {
        provider_name: "AI21",
        tag: "ai21/fp8",
        context_length: 256000,
        pricing: { prompt: "0.000002", completion: "0.000008" },
        uptime_last_30m: 100,
        quantization: "fp8",
      },
    ];
    const mapped = mapOpenRouterEndpoints(raw);
    expect(mapped[0]?.providerName).toBe("AI21");
    expect(mapped[0]?.uptimeLast30m).toBe(100);
  });
});

describe("a router's price", () => {
  it("is stored as unknown, not as free or as a usable number", () => {
    const pricing = pricingFromOpenRouterModel({ ...SAMPLE_MODEL, id: "openrouter/auto", pricing: { prompt: "-1", completion: "-1" } });
    expect(hasKnownPrice(pricing)).toBe(false);
    expect(hasKnownPrice(pricingFromOpenRouterModel(SAMPLE_MODEL))).toBe(true);
  });
});
