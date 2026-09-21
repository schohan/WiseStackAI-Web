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
