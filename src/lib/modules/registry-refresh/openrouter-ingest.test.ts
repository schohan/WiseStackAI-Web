import { describe, expect, it } from "vitest";
import {
  buildStagedModelUpsertFromOpenRouter,
  capabilitiesFromOpenRouterModel,
  pricingFromOpenRouterModel,
  providerNameFromPrefix,
  splitOpenRouterId,
} from "./openrouter-ingest";
import type { OpenRouterModel } from "./openrouter-client";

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

  it("maps pricing from per-token OpenRouter rates to per-1k tokens", () => {
    const pricing = pricingFromOpenRouterModel(SAMPLE_MODEL);
    expect(pricing.currency).toBe("USD");
    expect(pricing.input1kTokens).toBeCloseTo(0.003);
    expect(pricing.output1kTokens).toBeCloseTo(0.015);
  });

  it("derives registry capabilities from modalities and supported parameters", () => {
    const caps = capabilitiesFromOpenRouterModel(SAMPLE_MODEL);
    expect(caps).toContain("Chat");
    expect(caps).toContain("Vision");
    expect(caps).toContain("Function calling / Tools");
    expect(caps).toContain("Reasoning");
    expect(caps).not.toContain("Text-to-image");
  });

  it("labels image output models as Text-to-image", () => {
    const caps = capabilitiesFromOpenRouterModel({
      id: "google/gemini-2.5-flash-image",
      name: "Gemini 2.5 Flash Image",
      architecture: {
        modality: "text+image->text+image",
        input_modalities: ["image", "text"],
        output_modalities: ["image", "text"],
      },
    });
    expect(caps).toContain("Text-to-image");
    expect(caps).toContain("Vision");
  });

  it("infers Text-to-image from modality string when output_modalities omit image", () => {
    const caps = capabilitiesFromOpenRouterModel({
      id: "example/flux-like",
      name: "Example Image Gen",
      architecture: {
        modality: "text->image",
        input_modalities: ["text"],
        output_modalities: ["text"],
      },
    });
    expect(caps).toContain("Text-to-image");
    expect(caps).not.toContain("Vision");
  });

  it("builds staged model upsert payload with AA slug metadata", () => {
    const payload = buildStagedModelUpsertFromOpenRouter(SAMPLE_MODEL);
    expect(payload).toMatchObject({
      identifier: "claude-sonnet-4",
      displayName: "Claude Sonnet 4",
      contextWindow: 200000,
      artificialAnalysis: {
        modelSlug: "anthropic/claude-sonnet-4",
      },
      dataQuality: "partial",
    });
  });
});
