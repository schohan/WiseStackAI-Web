import { describe, expect, it } from "vitest";
import { resolveRegistryEnrichment } from "./registry-enrichment";
import type { InferenceModelDocument } from "./inference-model.schema";
import type { ModelDocument, ProviderDocument } from "./model-registry.schema";
import { ObjectId } from "mongodb";

describe("resolveRegistryEnrichment", () => {
  it("surfaces hosting endpoints and price ranges from catalog openRouter", () => {
    const doc = {
      _id: new ObjectId(),
      id: "meta-llama/llama-3.3-70b-instruct",
      name: "Llama 3.3 70B",
    } as InferenceModelDocument;

    const catalog = {
      _id: new ObjectId(),
      openRouter: {
        description: "Open weights instruct model",
        endpoints: [
          {
            providerName: "DeepInfra",
            tag: "deepinfra",
            pricing: { prompt: "0.0000001", completion: "0.00000032" },
            uptimeLast30m: 99.5,
          },
          {
            providerName: "Groq",
            tag: "groq",
            pricing: { prompt: "0.00000059", completion: "0.00000079" },
            uptimeLast30m: 98.2,
          },
        ],
      },
    } as ModelDocument;

    const enrichment = resolveRegistryEnrichment(doc, catalog);
    expect(enrichment.description).toContain("Open weights");
    expect(enrichment.hostingProviderCount).toBe(2);
    expect(enrichment.priceRangeInputPer1m?.min).toBeCloseTo(0.1, 2);
    expect(enrichment.priceRangeInputPer1m?.max).toBeCloseTo(0.59, 2);
    expect(enrichment.hostingEndpoints?.[0]?.providerName).toBe("DeepInfra");
  });

  it("collapses routing variants of the same provider when price and quantization match", () => {
    const doc = {
      _id: new ObjectId(),
      id: "assemblyai/assemblyai-tts-1",
    } as InferenceModelDocument;

    const catalog = {
      _id: new ObjectId(),
      openRouter: {
        endpoints: [
          {
            providerName: "AssemblyAI",
            tag: "assemblyai/eu-north-1",
            pricing: { prompt: "0.000015", completion: "0", discount: 0 },
            quantization: "unknown",
            uptimeLast30m: 100,
            maxCompletionTokens: 0,
            contextLength: 0,
          },
          {
            providerName: "AssemblyAI",
            tag: "assemblyai",
            pricing: { prompt: "0.000015", completion: "0" },
            quantization: "unknown",
            uptimeLast30m: null,
            maxCompletionTokens: 0,
            contextLength: 0,
          },
        ],
      },
    } as ModelDocument;

    const enrichment = resolveRegistryEnrichment(doc, catalog);
    expect(enrichment.hostingProviderCount).toBe(1);
    expect(enrichment.hostingEndpoints).toHaveLength(1);
    expect(enrichment.hostingEndpoints?.[0]?.providerName).toBe("AssemblyAI");
    expect(enrichment.hostingEndpoints?.[0]?.uptimeLast30m).toBe(100);
  });

  it("keeps a provider's distinct quotes and counts that provider once", () => {
    const doc = { _id: new ObjectId(), id: "openai/gpt-4o-mini" } as InferenceModelDocument;
    const catalog = {
      _id: new ObjectId(),
      openRouter: {
        endpoints: [
          {
            providerName: "Azure",
            tag: "azure",
            pricing: { prompt: "0.00000015", completion: "0.0000006" },
            quantization: "unknown",
          },
          {
            providerName: "OpenAI",
            tag: "openai",
            pricing: { prompt: "0.00000015", completion: "0.0000006" },
            quantization: "unknown",
          },
          {
            providerName: "Azure",
            tag: "azure/swedencentral",
            pricing: { prompt: "0.000000165", completion: "0.00000066" },
            quantization: "unknown",
          },
          {
            providerName: "DeepInfra",
            tag: "deepinfra/fp8",
            pricing: { prompt: "0.0000001", completion: "0.00000032" },
            quantization: "fp8",
            maxCompletionTokens: 8192,
          },
          {
            providerName: "DeepInfra",
            tag: "deepinfra/fp16",
            pricing: { prompt: "0.00000012", completion: "0.0000004" },
            quantization: "fp16",
            maxCompletionTokens: 16384,
          },
        ],
      },
    } as ModelDocument;

    const enrichment = resolveRegistryEnrichment(doc, catalog);
    expect(enrichment.hostingProviderCount).toBe(3);
    expect(enrichment.hostingEndpoints?.map((endpoint) => endpoint.providerName)).toEqual([
      "Azure",
      "OpenAI",
      "Azure",
      "DeepInfra",
      "DeepInfra",
    ]);
    expect(enrichment.hostingEndpoints?.map((endpoint) => endpoint.quantization)).toEqual([
      "unknown",
      "unknown",
      "unknown",
      "fp8",
      "fp16",
    ]);
  });

  it("merges a regional route into the same provider quote", () => {
    const doc = {
      _id: new ObjectId(),
      id: "meta-llama/llama-3.3-70b-instruct",
    } as InferenceModelDocument;
    const catalog = {
      _id: new ObjectId(),
      openRouter: {
        endpoints: [
          {
            providerName: "Google",
            tag: "google-vertex/us-central1",
            pricing: { prompt: "0.00000072", completion: "0.00000072" },
            quantization: "unknown",
            maxCompletionTokens: 8192,
            contextLength: 128000,
            uptimeLast30m: null,
          },
          {
            providerName: "Google",
            tag: "google-vertex",
            pricing: { prompt: "0.00000072", completion: "0.00000072" },
            quantization: "unknown",
            maxCompletionTokens: 115200,
            contextLength: 128000,
            uptimeLast30m: 99.2,
          },
        ],
      },
    } as ModelDocument;

    const enrichment = resolveRegistryEnrichment(doc, catalog);
    expect(enrichment.hostingProviderCount).toBe(1);
    expect(enrichment.hostingEndpoints).toHaveLength(1);
    expect(enrichment.hostingEndpoints?.[0]?.uptimeLast30m).toBe(99.2);
    expect(enrichment.hostingEndpoints?.[0]?.maxCompletionTokens).toBe(115200);
  });

  it("derives compliance hints from provider certifications", () => {
    const doc = { _id: new ObjectId(), id: "openai/gpt-4o" } as InferenceModelDocument;
    const provider = {
      _id: new ObjectId(),
      complianceCertifications: ["HIPAA BAA", "SOC 2 Type II"],
      dataProcessingLocations: ["US"],
      regions: ["us-east-1"],
    } as ProviderDocument;

    const enrichment = resolveRegistryEnrichment(doc, undefined, provider);
    expect(enrichment.complianceHints?.hipaa).toBe(true);
    expect(enrichment.complianceHints?.soc2).toBe(true);
    expect(enrichment.providerComplianceCertifications).toContain("HIPAA BAA");
  });
});
