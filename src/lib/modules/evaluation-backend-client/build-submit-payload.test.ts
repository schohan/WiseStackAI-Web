import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { buildEvalSubmitPayload, wireInferenceSettings } from "./build-submit-payload";
import { parseEvalSubmitPayload } from "../../../../mocks/execution-plane/src/submit-payload";
import type { EvaluationDocument } from "../../features/evaluations/workflows/runs/evaluation.schema";
import type { ModelDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";

describe("buildEvalSubmitPayload", () => {
  it("handles models without pricing", () => {
    const evaluation = {
      _id: new ObjectId(),
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;

    const model = {
      _id: evaluation.modelIds[0],
      displayName: "Test Model",
      providerId: new ObjectId(),
    } as ModelDocument;

    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [{ input: "hi", expectedOutput: "bye" }],
      models: [model],
    });

    expect(payload.models[0].pricing).toEqual({
      input1kTokens: 0,
      output1kTokens: 0,
    });
    expect(payload.agent_config).not.toHaveProperty("inference_settings");
  });

  it("omits null inferenceSettings so the mock backend accepts the payload", () => {
    const evaluation = {
      _id: new ObjectId(),
      config: { metrics: ["accuracy"], runsPerSample: 1, inferenceSettings: null },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;

    const model = {
      _id: evaluation.modelIds[0],
      displayName: "Test Model",
      providerId: new ObjectId(),
    } as ModelDocument;

    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [{ input: "hi", expectedOutput: "bye" }],
      models: [model],
    });

    expect(wireInferenceSettings(null)).toBeUndefined();
    expect(() => parseEvalSubmitPayload(payload)).not.toThrow();
  });

  it("attaches the provider URL and key for the selected model", () => {
    const providerId = new ObjectId();
    const evaluation = {
      _id: new ObjectId(),
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;
    const model = {
      _id: evaluation.modelIds[0],
      displayName: "GPT",
      providerId,
    } as ModelDocument;

    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [{ input: "hi", expectedOutput: "bye" }],
      models: [model],
      credentialsByProviderId: new Map([
        [
          providerId.toString(),
          {
            adapter: "openai-compatible",
            apiKey: "sk-direct",
            apiBaseUrl: "https://api.openai.com/v1",
            source: "database",
          },
        ],
      ]),
    });

    expect(payload.agent_config.api_key).toBe("sk-direct");
    expect(payload.agent_config.api_base_url).toBe("https://api.openai.com/v1");
    expect(payload.models?.[0]?.adapter).toBe("openai-compatible");
    expect(JSON.stringify(payload)).toContain("sk-direct");
  });

  it("sends the provider inference id when the provider is known", () => {
    const providerId = new ObjectId();
    const evaluation = {
      _id: new ObjectId(),
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;
    const model = {
      _id: evaluation.modelIds[0],
      displayName: "GPT",
      providerId,
      identifier: "gpt-4o-mini",
    } as ModelDocument;

    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [{ input: "hi", expectedOutput: "bye" }],
      models: [model],
      providersById: new Map([
        [providerId.toString(), { slug: "openai" } as never],
      ]),
    });

    expect(payload.models[0].inference_id).toBe("openai/gpt-4o-mini");
    expect(payload.agent_config.inference_id).toBe("openai/gpt-4o-mini");
  });
});
