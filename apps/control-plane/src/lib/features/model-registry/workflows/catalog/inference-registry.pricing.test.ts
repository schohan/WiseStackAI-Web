import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import type { InferenceModelDocument } from "./inference-model.schema";
import {
  catalogModelIdFromInferenceDoc,
  pricingFromCatalogModel,
  pricingPer1kFromInferenceDoc,
  resolveRegistryPricing,
} from "./inference-registry.service";
import type { ModelDocument } from "./model-registry.schema";

describe("registry pricing extraction", () => {
  it("reads OpenRouter per-token pricing", () => {
    const doc = {
      _id: "x",
      pricing: { prompt: "0.000015", completion: "0.000075", currency: "USD" },
    } as unknown as InferenceModelDocument;

    const p = pricingPer1kFromInferenceDoc(doc);
    expect(p.input1kTokens).toBeCloseTo(0.015, 6);
    expect(p.output1kTokens).toBeCloseTo(0.075, 6);
    expect(p.currency).toBe("USD");
  });

  it("reads pricingByModality text blocks (per 1M tokens)", () => {
    const doc = {
      _id: "x",
      pricingByModality: {
        text: {
          currency: "USD",
          input1mTokens: 5,
          output1mTokens: 25,
        },
      },
    } as unknown as InferenceModelDocument;

    expect(pricingPer1kFromInferenceDoc(doc)).toEqual({
      input1kTokens: 0.005,
      output1kTokens: 0.025,
      currency: "USD",
    });
  });

  it("falls back to catalog pricingByModality when inference has no rates", () => {
    const doc = {
      _id: "x",
      modelSlug: "claude-opus-4-7-non-reasoning",
    } as unknown as InferenceModelDocument;

    const catalog = {
      modelSlug: "claude-opus-4-7-non-reasoning",
      pricingByModality: {
        text: {
          currency: "USD",
          input1mTokens: 5,
          output1mTokens: 25,
        },
      },
    } as unknown as ModelDocument;

    expect(pricingFromCatalogModel(catalog)).toEqual({
      input1kTokens: 0.005,
      output1kTokens: 0.025,
      currency: "USD",
    });

    expect(resolveRegistryPricing(doc, catalog)).toEqual({
      input1kTokens: 0.005,
      output1kTokens: 0.025,
      currency: "USD",
    });
  });

  it("prefers catalog pricing over inference doc when both have rates", () => {
    const doc = {
      _id: "x",
      pricing: { prompt: "0.000015", completion: "0.000075", currency: "USD" },
    } as unknown as InferenceModelDocument;

    const catalog = {
      pricing: {
        input1kTokens: 0.00025,
        output1kTokens: 0.0007999999999999999,
        currency: "USD",
      },
    } as unknown as ModelDocument;

    expect(resolveRegistryPricing(doc, catalog)).toEqual({
      input1kTokens: 0.00025,
      output1kTokens: 0.0007999999999999999,
      currency: "USD",
    });
  });
});

describe("catalogModelIdFromInferenceDoc", () => {
  const sharedTailMatch = {
    _id: new ObjectId("6a433ca72cd52aca7ac4cb88"),
  } as ModelDocument;

  it("keeps the inference model's own staged id when another model shares the slug tail", () => {
    const doc = {
      _id: new ObjectId(),
      id: "mistral/mistral-large",
      stagedModelId: "6a25cc9d0b4459f22f83eab8",
    } as unknown as InferenceModelDocument;

    expect(catalogModelIdFromInferenceDoc(doc, sharedTailMatch)).toBe(
      "6a25cc9d0b4459f22f83eab8",
    );
  });

  it("uses the slug-matched catalog model when the inference doc has no staged id", () => {
    const doc = {
      _id: new ObjectId(),
      id: "mistral/mistral-large",
    } as unknown as InferenceModelDocument;

    expect(catalogModelIdFromInferenceDoc(doc, sharedTailMatch)).toBe(
      "6a433ca72cd52aca7ac4cb88",
    );
  });
});
