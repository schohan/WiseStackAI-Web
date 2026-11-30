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

  it("saves document Q&A drafts as rag cases with the answer chunks as gold passages", () => {
    const row = mapSynthesisDraft({
      input: "How long do refunds take?",
      expected_output: "14 days.",
      context: ["Shipping is free.", "Refunds take 14 days.", "Support is 24/7."],
      source_file: "faq.md",
      question_type: "lookup",
      answerable: true,
      answer_chunks: [1],
    }, "job:3", { runner: "live" });

    expect(row.kind).toBe("rag");
    expect(row.context).toEqual(["Shipping is free.", "Refunds take 14 days.", "Support is 24/7."]);
    expect(row.referenceContexts).toEqual(["Refunds take 14 days."]);
    expect(row.reference).toBe("14 days.");
    expect(row).toMatchObject({ answerable: true, questionType: "lookup", sourceFile: "faq.md" });
    expect(GoldenDatasetService.parseSamples([row], "json")).toEqual([row]);
  });

  it("keeps unanswerable cases without gold passages", () => {
    const row = mapSynthesisDraft({
      input: "What is the CEO's salary?",
      expected_output: "The provided context does not contain the answer.",
      context: ["Shipping is free.", "Support is 24/7."],
      source_file: undefined,
      question_type: "unanswerable",
      answerable: false,
      answer_chunks: [],
    }, "job:4", {});

    expect(row.kind).toBe("rag");
    expect(row.answerable).toBe(false);
    expect(row.referenceContexts).toBeUndefined();
    expect(GoldenDatasetService.parseSamples([row], "json")).toEqual([row]);
  });
});
