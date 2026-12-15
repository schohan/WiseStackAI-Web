import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "../../../lib/features/golden-datasets/workflows/datasets/golden-dataset.service";

describe("GoldenDatasetService.parseSamples — extended fields", () => {
  it("parses optional context and sourceFile", () => {
    const samples = GoldenDatasetService.parseSamples(
      [
        {
          input: "Q?",
          expectedOutput: "A.",
          context: ["chunk 1", "chunk 2"],
          sourceFile: "policy.pdf",
        },
      ],
      "json",
    );
    expect(samples[0].context).toEqual(["chunk 1", "chunk 2"]);
    expect(samples[0].sourceFile).toBe("policy.pdf");
  });

  it("parses JSONL format", () => {
    const samples = GoldenDatasetService.parseSamples(
      '{"input":"q1","expectedOutput":"a1"}\n{"input":"q2","expectedOutput":"a2"}\n',
      "jsonl",
    );
    expect(samples).toHaveLength(2);
  });
});
