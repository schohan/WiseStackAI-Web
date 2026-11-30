import { ObjectId } from "mongodb";
import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import { quickCompareCase, SaveAsCaseError } from "./save-as-case";

const trial = {
  _id: new ObjectId("6b0c7f93b3baa4de8e21d4fc"),
  prompt: "What is the total on this receipt?",
  attachment: { fileId: "6b0c7f93b3baa4de8e21d4fa", name: "receipt.png", mimeType: "image/png" },
  runs: [],
};

describe("quickCompareCase", () => {
  it("keeps the prompt, the attached image and the answer for an image question", () => {
    const sample = quickCompareCase(trial, " $12.50 ", "image_qa");
    expect(sample).toMatchObject({
      id: "qc-6b0c7f93b3baa4de8e21d4fc-1",
      kind: "text_generation",
      input: "What is the total on this receipt?",
      expected: { type: "equals", value: "$12.50" },
      reference: "$12.50",
      files: [trial.attachment],
      metadata: { quickCompareId: "6b0c7f93b3baa4de8e21d4fc" },
    });
    expect(GoldenDatasetService.parseSamples([sample], "json")).toEqual([sample]);
  });

  it("stores extraction answers as JSON fields and refuses text", () => {
    const sample = quickCompareCase(trial, '{"total": "$12.50", "merchant": "Blue Bottle"}', "field_extraction");
    expect(sample.kind).toBe("structured_output");
    expect(sample.expected).toEqual({ type: "equals", value: { total: "$12.50", merchant: "Blue Bottle" } });
    expect(GoldenDatasetService.parseSamples([sample], "json")).toEqual([sample]);
    expect(() => quickCompareCase(trial, "$12.50", "field_extraction")).toThrow(SaveAsCaseError);
    expect(() => quickCompareCase(trial, "  ", "image_qa")).toThrow(/expected answer/);
  });

  it("gives each run its own case id", () => {
    expect(quickCompareCase({ ...trial, runs: [{} as never, {} as never] }, "x", "image_qa").id).toBe("qc-6b0c7f93b3baa4de8e21d4fc-3");
  });
});
