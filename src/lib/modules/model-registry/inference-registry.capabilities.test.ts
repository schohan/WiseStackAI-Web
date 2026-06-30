import { describe, expect, it } from "vitest";
import type { InferenceModelDocument } from "./inference-model.schema";
import { normalizeRegistrySlug } from "./inference-model.schema";
import {
  capabilitiesFromInferenceDoc,
  resolveRegistryBenchmarks,
  resolveRegistryCapabilities,
  resolveStagedModelCapabilities,
} from "./inference-registry.service";
import {
  capabilitiesFromModalityString,
  computeRegistryCapabilityCounts,
  mergeSupportFlagsIntoCapabilities,
  modalityToCapabilityLabel,
  REGISTRY_CAPABILITY_FILTER_OPTIONS,
  REGISTRY_CAPABILITY_FILTER_TIERS,
  registryCapabilityMatchesFilter,
} from "./registry-capabilities";
import type { ModelDocument } from "./model-registry.schema";

describe("registry capabilities and benchmarks", () => {
  it("normalizes slug tails for catalog lookup", () => {
    expect(normalizeRegistrySlug("claude-opus-4.7")).toBe("claude-opus-4-7");
  });

  it("derives capabilities from inference supports* flags", () => {
    const doc = {
      _id: "x",
      supportsLlmText: true,
      supportsTextToImage: true,
      supportsImageEditing: true,
    } as unknown as InferenceModelDocument;

    expect(capabilitiesFromInferenceDoc(doc)).toEqual([
      "Chat",
      "Text-to-image",
      "Image editing",
    ]);
  });

  it("derives Embedding from output modalities and capability slugs", () => {
    const doc = {
      _id: "x",
      output_modalities: ["embed"],
      capabilities: ["embeddings"],
    } as unknown as InferenceModelDocument;

    expect(capabilitiesFromInferenceDoc(doc)).toEqual(["Embedding"]);
  });

  it("merges catalog benchmarks when slug tails differ by punctuation", () => {
    const doc = { _id: "x", modelSlug: "anthropic/claude-opus-4.7" } as unknown as InferenceModelDocument;
    const catalog = {
      modelSlug: "claude-opus-4-7",
      benchmarks: { mmlu: 0.88, humanEval: 0 },
    } as unknown as ModelDocument;

    expect(resolveRegistryBenchmarks(doc, catalog)).toEqual({ mmlu: 0.88 });
  });

  it("exposes use-case-oriented capability filter tiers", () => {
    expect(REGISTRY_CAPABILITY_FILTER_TIERS.map((t) => t.label)).toEqual([
      "Core text",
      "RAG stack",
      "Agents",
      "Multimodal",
      "Generation",
    ]);
    expect(REGISTRY_CAPABILITY_FILTER_OPTIONS).toEqual([
      "Chat",
      "Reasoning",
      "Code",
      "Embedding",
      "Reranking",
      "Function calling / Tools",
      "Vision",
      "Speech-to-text",
      "Text-to-speech",
      "Text-to-image",
      "Image editing",
      "Text-to-video",
      "Image-to-video",
    ]);
  });

  it("matches embedding filter against modality and capability synonyms", () => {
    expect(
      registryCapabilityMatchesFilter(["Embedding"], ["Embedding"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["embeddings"], ["Embedding"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["Chat"], ["Embedding"]),
    ).toBe(false);
  });

  it("matches core text, agent, and multimodal filters", () => {
    expect(
      registryCapabilityMatchesFilter(["Reasoning"], ["Reasoning"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["code-generation"], ["Code"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["function-calling"], ["Function calling / Tools"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["vision"], ["Vision"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["transcription"], ["Speech-to-text"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["Text-to-speech"], ["Text-to-speech"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["transcription"], ["Text-to-speech"]),
    ).toBe(false);
  });

  it("matches RAG reranking filter", () => {
    expect(
      registryCapabilityMatchesFilter(["rerank"], ["Reranking"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["cross-encoder"], ["Reranking"]),
    ).toBe(true);
  });

  it("filters by exact capability label", () => {
    expect(
      registryCapabilityMatchesFilter(
        ["Chat", "Text-to-image"],
        ["Text-to-image"],
      ),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["Chat"], ["Text-to-image"]),
    ).toBe(false);
    expect(
      registryCapabilityMatchesFilter(["Chat"], ["chat"]),
    ).toBe(true);
  });

  it("does not match text-to-image when filtering vision only", () => {
    expect(
      registryCapabilityMatchesFilter(["Text-to-image"], ["Vision"]),
    ).toBe(false);
  });

  it("computes faceted capability counts", () => {
    const rows = [
      { capabilities: ["Chat", "Code"] },
      { capabilities: ["Chat", "Vision"] },
      { capabilities: ["Embedding"] },
    ];
    expect(computeRegistryCapabilityCounts(rows)).toMatchObject({
      Chat: 2,
      Code: 1,
      Vision: 1,
      Embedding: 1,
      Reasoning: 0,
    });
  });

  it("merges legacy staged supports* flags into capabilities slugs", () => {
    expect(
      mergeSupportFlagsIntoCapabilities(["chat"], {
        supportsTextToImage: true,
        supportsImageToVideo: true,
      }),
    ).toEqual(["chat", "text-to-image", "image-to-video"]);
  });

  it("resolveRegistryCapabilities prefers inference then catalog", () => {
    const doc = {
      _id: "x",
      supportsLlmText: true,
    } as unknown as InferenceModelDocument;
    const catalog = {
      capabilities: ["code", "reasoning"],
    } as unknown as ModelDocument;

    expect(resolveRegistryCapabilities(doc, catalog)).toEqual([
      "Chat",
      "Code",
      "Reasoning",
    ]);
  });

  it("maps catalog output image modalities to Text-to-image for staged rows", () => {
    const model = {
      capabilities: ["chat", "vision"],
      artificialAnalysis: {
        inputModalities: ["image", "text"],
        outputModalities: ["image", "text"],
      },
    } as unknown as ModelDocument;

    const caps = resolveStagedModelCapabilities(model);
    expect(caps).toContain("Text-to-image");
    expect(caps).toContain("Vision");
    expect(caps).not.toContain("Image");
    expect(
      registryCapabilityMatchesFilter(caps, ["Text-to-image"]),
    ).toBe(true);
  });

  it("preserves canonical Text-to-image label from stored capabilities", () => {
    const model = {
      capabilities: ["Text-to-image"],
      artificialAnalysis: {
        outputModalities: ["image"],
      },
    } as unknown as ModelDocument;

    expect(resolveStagedModelCapabilities(model)).toContain("Text-to-image");
  });

  it("maps modality tokens to directional capability labels", () => {
    expect(modalityToCapabilityLabel("image", "input")).toBe("Vision");
    expect(modalityToCapabilityLabel("image", "output")).toBe("Text-to-image");
    expect(capabilitiesFromModalityString("text+image->text+image")).toEqual([
      "Vision",
      "Text-to-image",
    ]);
    expect(capabilitiesFromModalityString("text->image")).toEqual([
      "Text-to-image",
    ]);
  });
});
