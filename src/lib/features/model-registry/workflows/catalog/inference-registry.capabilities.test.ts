import { describe, expect, it } from "vitest";
import type { InferenceModelDocument } from "./inference-model.schema";
import { normalizeRegistrySlug } from "./inference-model.schema";
import {
  capabilitiesFromInferenceDoc,
  resolveRegistryLeaderboardScores,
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
      "Text-to-text",
      "Chat",
      "Text-to-image",
      "Image editing",
    ]);
  });

  it("maps text output modalities to Text-to-text and Chat", () => {
    const doc = {
      _id: "x",
      output_modalities: ["text"],
      architecture: {
        modality: "text->text",
        input_modalities: ["text", "file"],
        output_modalities: ["text"],
      },
    } as unknown as InferenceModelDocument;

    expect(capabilitiesFromInferenceDoc(doc)).toEqual([
      "Text-to-text",
      "Document",
      "Chat",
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
      leaderboardScores: { mmlu: 0.88, humanEval: 0 },
    } as unknown as ModelDocument;

    expect(resolveRegistryLeaderboardScores(doc, catalog)).toEqual({ mmlu: 0.88 });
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
      "Text-to-text",
      "Chat",
      "Reasoning",
      "Code",
      "Structured outputs",
      "Embedding",
      "Reranking",
      "Function calling / Tools",
      "Vision",
      "Speech-to-text",
      "Text-to-speech",
      "Video understanding",
      "Document",
      "Any-to-any",
      "Text-to-image",
      "Image editing",
      "Text-to-video",
      "Image-to-video",
      "Audio-to-audio",
      "Text-to-3D",
      "Image-to-3D",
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
      "Text-to-text": 0,
    });
  });

  it("merges legacy staged supports* flags into capabilities slugs", () => {
    expect(
      mergeSupportFlagsIntoCapabilities(["chat"], {
        supportsTextToImage: true,
        supportsImageToVideo: true,
      }),
    ).toEqual(["chat", "text-to-image", "image-to-video"]);
    expect(
      mergeSupportFlagsIntoCapabilities([], { supportsLlmText: true }),
    ).toEqual(["text-to-text", "chat"]);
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
      "Text-to-text",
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

  it("derives text-to-video and image-to-video from staged modalities", () => {
    const model = {
      capabilities: [],
      artificialAnalysis: {
        inputModalities: ["text", "image"],
        outputModalities: ["video"],
      },
    } as unknown as ModelDocument;

    const caps = resolveStagedModelCapabilities(model);
    expect(caps).toEqual(["Text-to-video", "Image-to-video"]);
    expect(registryCapabilityMatchesFilter(caps, ["Text-to-video"])).toBe(true);
    expect(registryCapabilityMatchesFilter(caps, ["Image-to-video"])).toBe(true);
    expect(caps).not.toContain("Vision");
    expect(caps).not.toContain("Chat");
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
      "Text-to-text",
      "Text-to-image",
      "Vision",
    ]);
    expect(capabilitiesFromModalityString("text->image")).toEqual([
      "Text-to-image",
    ]);
    expect(capabilitiesFromModalityString("text->text")).toEqual(["Text-to-text"]);
    expect(capabilitiesFromModalityString("text->video")).toEqual(["Text-to-video"]);
    expect(capabilitiesFromModalityString("text+image->video")).toEqual([
      "Text-to-video",
      "Image-to-video",
    ]);
    expect(capabilitiesFromModalityString("image->video")).toEqual(["Image-to-video"]);
    expect(capabilitiesFromModalityString("text+image+video->text+video")).toEqual([
      "Text-to-text",
      "Vision",
      "Video understanding",
      "Text-to-video",
      "Image-to-video",
    ]);
    expect(modalityToCapabilityLabel("file", "input")).toBe("Document");
    expect(modalityToCapabilityLabel("video", "input")).toBe("Video understanding");
    expect(modalityToCapabilityLabel("video", "output")).toBe("Text-to-video");
    expect(modalityToCapabilityLabel("text", "output")).toBe("Text-to-text");
    expect(modalityToCapabilityLabel("text", "input")).toBeNull();
    expect(modalityToCapabilityLabel("speech", "output")).toBe("Text-to-speech");
    expect(modalityToCapabilityLabel("transcription", "output")).toBe(
      "Speech-to-text",
    );
    expect(modalityToCapabilityLabel("rerank", "output")).toBe("Reranking");
    expect(modalityToCapabilityLabel("decisions", "output")).toBe(
      "Structured outputs",
    );
  });

  it("treats Hugging Face text-generation as Text-to-text, not Chat", () => {
    expect(
      registryCapabilityMatchesFilter(["text-generation"], ["Text-to-text"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["text2text-generation"], ["Text-to-text"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["text-generation"], ["Chat"]),
    ).toBe(false);
    expect(
      registryCapabilityMatchesFilter(["conversational"], ["Chat"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["structured_outputs"], ["Structured outputs"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["any-to-any"], ["Any-to-any"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["video-text-to-text"], ["Video understanding"]),
    ).toBe(true);
    expect(
      registryCapabilityMatchesFilter(["document-question-answering"], ["Document"]),
    ).toBe(true);
  });
});
