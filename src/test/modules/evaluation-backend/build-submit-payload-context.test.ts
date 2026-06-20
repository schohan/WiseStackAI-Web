import { describe, expect, it } from "vitest";
import { buildEvalSubmitPayload } from "../../../lib/modules/evaluation-backend-client/build-submit-payload";
import { ObjectId } from "mongodb";

describe("buildEvalSubmitPayload — context forwarding", () => {
  it("includes context and evaluation_criteria when present", () => {
    const evaluation = {
      _id: new ObjectId(),
      modelIds: [new ObjectId()],
      config: { metrics: ["relevance"], runsPerSample: 1, inferenceSettings: null },
    } as never;

    const payload = buildEvalSubmitPayload({
      evaluation,
      organizationId: new ObjectId(),
      samples: [
        {
          input: "Q",
          expectedOutput: "A",
          context: ["doc chunk"],
          evaluationCriteria: ["relevance"],
        },
      ],
      models: [
        {
          _id: new ObjectId(),
          displayName: "M",
          providerId: new ObjectId(),
          pricing: { input1kTokens: 1, output1kTokens: 2 },
        },
      ] as never,
    });

    expect(payload.dataset.samples[0].context).toEqual(["doc chunk"]);
    expect(payload.dataset.samples[0].evaluation_criteria).toEqual(["relevance"]);
  });
});
