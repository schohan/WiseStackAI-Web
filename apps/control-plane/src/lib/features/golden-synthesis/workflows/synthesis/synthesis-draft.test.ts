import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "../../../golden-datasets/workflows/datasets/golden-dataset.service";
import { mapSynthesisDraft, normalizeSynthesisDraft } from "./synthesis-draft";

describe("synthesis draft rows", () => {
  it("converts an already saved job's rows into reviewable, saveable cases", () => {
    const row = normalizeSynthesisDraft({
      input: "Summarize this page",
      expectedOutput: "A concise summary",
      context: ["Source passage"],
      sourceFile: "page.pdf",
      evaluationCriteria: ["Faithfulness"],
      synthesisMetadata: { runner: "mock" },
    }, "job:1");

    expect(row.expected).toEqual({ type: "equals", value: "A concise summary" });
    expect(row.referenceContexts).toEqual(["Source passage"]);
    expect(row.sourceFile).toBe("page.pdf");
    expect(row.metadata).toEqual({
      evaluationCriteria: ["Faithfulness"],
      synthesis: { runner: "mock" },
    });
    expect(GoldenDatasetService.parseSamples([row], "json")).toEqual([row]);
    expect(normalizeSynthesisDraft(row, "ignored")).toBe(row);
  });

  it("produces saveable cases directly from new execution results", () => {
    const row = mapSynthesisDraft({
      input: "Question?",
      expected_output: "Answer",
    }, "job:2", { runner: "live" });

    expect(GoldenDatasetService.parseSamples([row], "json")).toEqual([row]);
    expect(row.expected).toEqual({ type: "equals", value: "Answer" });
  });
});
