import { describe, expect, it } from "vitest";
import { ObjectId } from "mongodb";
import { buildEvalSubmitPayload, wireInferenceSettings } from "./build-submit-payload";
import { parseEvalSubmitPayload } from "../../../../mocks/execution-plane/src/submit-payload";
import type { EvaluationDocument } from "../evaluations/evaluation.schema";
import type { ModelDocument } from "../model-registry/model-registry.schema";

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
});
