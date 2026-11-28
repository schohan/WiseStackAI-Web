import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { buildEvalSubmitPayload, wireInferenceSettings } from "./build-submit-payload";
import { parseEvalSubmitPayload } from "../../../../../../test/support/execution-plane/src/submit-payload";
import type { EvaluationDocument } from "../../features/evaluations/workflows/runs/evaluation.schema";
import type { GoldenDatasetSample } from "../../features/golden-datasets/workflows/datasets/golden-dataset.schema";
import type { ModelDocument } from "../../features/model-registry/workflows/catalog/model-registry.schema";

function testCase(overrides: Partial<GoldenDatasetSample> = {}): GoldenDatasetSample {
  return {
    id: "case-1",
    kind: "text_generation",
    input: "hi",
    expected: { type: "equals", value: "bye" },
    environment: { locale: "en" },
    metadata: { owner: "test" },
    tags: ["smoke"],
    sourceFile: "fixture.json",
    ...overrides,
  };
}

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
      samples: [testCase()],
      models: [model],
    });

    expect(payload.models[0].pricing).toEqual({
      input1kTokens: 0,
      output1kTokens: 0,
    });
    expect(payload.agent_config).not.toHaveProperty("inference_settings");
  });

  it("omits null run controls so the execution contract accepts the payload", () => {
    const evaluation = {
      _id: new ObjectId(),
      config: {
        metrics: ["accuracy"],
        runsPerSample: 1,
        seed: null,
        concurrency: null,
        timeoutSeconds: null,
        maxRetries: null,
        budget: { maxCostUsd: null, maxTokens: null },
        temperature: null,
      },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;

    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [testCase()],
      models: [
        { _id: evaluation.modelIds[0], displayName: "Test Model", providerId: new ObjectId() },
      ] as ModelDocument[],
      mockScenario: "success-realistic",
    });

    const wire = JSON.parse(JSON.stringify(payload)) as typeof payload;
    expect(wire.eval_config).toEqual({
      metrics: ["accuracy"],
      max_retries: 2,
      metadata: { mock_scenario: "success-realistic" },
    });
    expect(wire.agent_config).not.toHaveProperty("inference_settings");
    expect(() => parseEvalSubmitPayload(wire)).not.toThrow();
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
      samples: [testCase()],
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
      samples: [testCase()],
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
      samples: [testCase()],
      models: [model],
      providersById: new Map([
        [providerId.toString(), { slug: "openai" } as never],
      ]),
    });

    expect(payload.models[0].inference_id).toBe("openai/gpt-4o-mini");
    expect(payload.agent_config.inference_id).toBe("openai/gpt-4o-mini");
  });

  it("forwards every typed test-case field without legacy aliases", () => {
    const evaluation = {
      _id: new ObjectId(),
      config: { metrics: ["accuracy"], runsPerSample: 1 },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;
    const sample = testCase({
      kind: "chat",
      input: [{ role: "user", content: "hello" }],
      context: { tenant: "acme" },
      expected: { type: "contains", value: ["hello", "world"] },
    });
    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [sample],
      models: [
        { _id: evaluation.modelIds[0], displayName: "Test Model", providerId: new ObjectId() },
      ] as ModelDocument[],
    });

    expect(payload.dataset.samples).toEqual([sample]);
    expect(payload.dataset.samples[0]).not.toHaveProperty("expected_output");
  });

  it("forwards persisted run controls to the execution payload", () => {
    const evaluation = {
      _id: new ObjectId(),
      config: {
        metrics: ["accuracy"],
        runsPerSample: 3,
        temperature: 0.2,
        seed: 42,
        concurrency: 4,
        budget: { maxCostUsd: 2.5, maxTokens: 800 },
        timeoutSeconds: 30,
        maxRetries: 2,
        parameters: { top_p: 0.9 },
      },
      modelIds: [new ObjectId()],
    } as unknown as EvaluationDocument;
    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [testCase()],
      models: [
        { _id: evaluation.modelIds[0], displayName: "Test Model", providerId: new ObjectId() },
      ] as ModelDocument[],
    });

    expect(payload.runs_per_sample).toBe(3);
    expect(payload.eval_config).toMatchObject({
      seed: 42,
      concurrency: 4,
      budget: { max_cost_usd: 2.5, max_tokens: 800 },
      timeout_seconds: 30,
      max_retries: 2,
    });
    expect(payload.agent_config.inference_settings).toMatchObject({
      temperature: 0.2,
      seed: 42,
      top_p: 0.9,
    });
  });
});
