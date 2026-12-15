import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { benchmarkRunInput, type RunInputSources } from "../../../lib/features/benchmarks/workflows/runs/benchmark-run-input";
import type { BenchmarkDocument } from "../../../lib/features/benchmarks/workflows/runs/benchmark.schema";
import type { GoldenDatasetSample } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.schema";
import type { ModelDocument } from "../../../lib/features/model-registry/workflows/catalog/model-registry.schema";

const providerId = new ObjectId();
const sample: GoldenDatasetSample = {
  id: "case-1",
  kind: "text_generation",
  input: "hi",
  expected: { type: "equals", value: "bye" },
  environment: {},
  metadata: {},
  tags: [],
};
const model = (identifier: string, patch: Partial<ModelDocument> = {}) =>
  ({ _id: new ObjectId(), displayName: identifier.toUpperCase(), providerId, identifier, ...patch }) as ModelDocument;

function sources(patch: Partial<RunInputSources> = {}, config: Record<string, unknown> = {}): RunInputSources {
  const models = patch.models ?? [model("alpha", { pricing: { input1kTokens: 0.01, output1kTokens: 0.02 } as never })];
  return {
    benchmark: {
      _id: new ObjectId(),
      modelIds: models.map((m) => m._id),
      config: { metrics: ["accuracy"], runsPerSample: 1, ...config },
    } as unknown as BenchmarkDocument,
    samples: [sample],
    metrics: ["accuracy"],
    models,
    providersById: new Map([[providerId.toString(), { slug: "acme" } as never]]),
    adapterByProviderId: new Map([[providerId.toString(), "openrouter"]]),
    ...patch,
  };
}

describe("benchmarkRunInput", () => {
  it("names models by inference id and provider, with prices, and holds no keys", () => {
    const input = benchmarkRunInput(sources());
    expect(input.models).toEqual([
      expect.objectContaining({ displayName: "ALPHA", inferenceId: "acme/alpha", providerSlug: "acme", pricing: { input1kTokens: 0.01, output1kTokens: 0.02 } }),
    ]);
    expect(JSON.stringify(input)).not.toMatch(/apiKey|api_key/);
    expect(input).toMatchObject({ runsPerSample: 1, maxAttempts: 3, metrics: ["accuracy"] });
    expect(input).not.toHaveProperty("inferenceSettings");
  });

  it("keeps the benchmark's model order and pins OpenRouter hosts only for OpenRouter", () => {
    const [a, b] = [model("alpha"), model("beta")];
    const routing = { hosts: ["azure"], priced: { inputPer1m: 1, outputPer1m: 2 } } as never;
    const base = sources({ models: [b!, a!] });
    base.benchmark.modelIds = [a!._id, b!._id];
    base.hostRouting = new Map([[a!._id.toString(), routing]]);
    const input = benchmarkRunInput(base);
    expect(input.models.map((m) => m.displayName)).toEqual(["ALPHA", "BETA"]);
    expect(input.models[0]).toMatchObject({ hostingOnly: ["azure"], pricing: { input1kTokens: 0.001, output1kTokens: 0.002 } });
    const direct = benchmarkRunInput({ ...base, adapterByProviderId: new Map([[providerId.toString(), "openai-compatible"]]) });
    expect(direct.models[0]).not.toHaveProperty("hostingOnly");
  });

  it("carries run controls, the prompt, dataset scoring and the judge", () => {
    const judge = model("judge");
    const input = benchmarkRunInput(
      sources(
        {
          metrics: ["accuracy", "faithfulness"],
          judgeModel: judge,
          prompt: { templateId: "t1", version: 2, name: "P", body: "Answer: {{input}}" },
          fieldSchema: [{ name: "total", type: "money" }],
          criteria: ["Is polite"],
        },
        {
          temperature: 0.3,
          seed: 7,
          maxRetries: 0,
          concurrency: 2,
          runsPerSample: 3,
          budget: { maxTokens: 500, maxCostUsd: null },
          judge: { modelId: judge._id.toString(), temperature: 0.1 },
        },
      ),
    );
    expect(input).toMatchObject({
      runsPerSample: 3,
      maxAttempts: 1,
      concurrency: 2,
      budget: { maxTokens: 500 },
      inferenceSettings: { temperature: 0.3, seed: 7 },
      prompt: { templateId: "t1", version: 2, body: "Answer: {{input}}" },
      fieldSchema: [{ name: "total", type: "money" }],
      criteria: ["Is polite"],
      judge: { model: { inferenceId: "acme/judge" }, temperature: 0.1, promptTemplateId: "rag-claim-v1" },
    });
    expect(input.budget).not.toHaveProperty("maxCostUsd");
  });

  it("sends no judge when no metric uses one", () => {
    expect(benchmarkRunInput(sources({ judgeModel: model("judge") }))).not.toHaveProperty("judge");
  });
});
