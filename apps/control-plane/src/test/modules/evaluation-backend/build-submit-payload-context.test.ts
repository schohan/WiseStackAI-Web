import { describe, expect, it } from "vitest";
import { buildEvalSubmitPayload } from "../../../lib/modules/evaluation-backend-client/build-submit-payload";
import { ObjectId } from "mongodb";

describe("buildEvalSubmitPayload — typed case forwarding", () => {
  it("includes the typed context and assertion when present", () => {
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
          id: "case-context",
          kind: "rag",
          input: "Q",
          context: { documents: ["doc chunk"] },
          expected: { type: "contains", value: "A" },
          environment: {},
          metadata: {},
          tags: ["relevance"],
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

    expect(payload.dataset.samples[0].context).toEqual({ documents: ["doc chunk"] });
    expect(payload.dataset.samples[0].expected).toEqual({ type: "contains", value: "A" });
  });
});
