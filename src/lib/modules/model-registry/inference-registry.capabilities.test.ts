import { describe, expect, it } from "vitest";
import type { InferenceModelDocument } from "./inference-model.schema";
import { normalizeRegistrySlug } from "./inference-model.schema";
import {
  capabilitiesFromInferenceDoc,
  resolveRegistryBenchmarks,
  resolveRegistryCapabilities,
} from "./inference-registry.service";
import {
  mergeSupportFlagsIntoCapabilities,
  REGISTRY_CAPABILITY_FILTER_OPTIONS,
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

  it("merges catalog benchmarks when slug tails differ by punctuation", () => {
    const doc = { _id: "x", modelSlug: "anthropic/claude-opus-4.7" } as unknown as InferenceModelDocument;
    const catalog = {
      modelSlug: "claude-opus-4-7",
      benchmarks: { mmlu: 0.88, humanEval: 0 },
    } as unknown as ModelDocument;

    expect(resolveRegistryBenchmarks(doc, catalog)).toEqual({ mmlu: 0.88 });
  });

  it("exposes filter options that match stored support labels", () => {
    expect(REGISTRY_CAPABILITY_FILTER_OPTIONS).toEqual([
      "Chat",
      "Text-to-image",
      "Image editing",
      "Text-to-speech",
      "Text-to-video",
      "Image-to-video",
    ]);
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
});
