import { describe, expect, it } from "vitest";
import { citedSentences, numberChunks } from "../../../lib/features/benchmarks/workflows/runtime/citations";
import { makeRecord, type NormalizedRecord } from "../../../lib/features/benchmarks/workflows/runtime/dataset-normalizer";
import { parsePromptTemplate, PromptRenderError, recordSlotValues, renderForRecord } from "../../../lib/features/benchmarks/workflows/runtime/prompt-render";

function record(fields: Partial<NormalizedRecord> = {}): NormalizedRecord {
  return makeRecord({ index: 0, input: "What is the refund window?", expectedOutput: "30 days", ...fields });
}

describe("prompt rendering per case", () => {
  it("ignores a malformed prompt snapshot", () => {
    expect(parsePromptTemplate(null)).toBeNull();
    expect(parsePromptTemplate({ templateId: "t1", version: "2", body: "x" })).toBeNull();
    expect(parsePromptTemplate({ templateId: "t1", version: 2, body: "Answer: {{question}}", name: "n" })).toEqual({
      templateId: "t1",
      version: 2,
      body: "Answer: {{question}}",
    });
  });

  it("fills input, question and context but never answers", () => {
    const values = recordSlotValues(
      record({
        rawInput: {
          user_input: "Total?",
          receipt_text: "TOTAL 12.50",
          retrieved_contexts: [{ content: "page 1" }, "page 2"],
          expected: "12.50",
        },
      }),
    );
    expect(values.question).toBe("Total?");
    expect(values.receipt_text).toBe("TOTAL 12.50");
    expect(values.context).toBe("[1] page 1\n\n[2] page 2");
    expect(values.expected).toBeUndefined();
  });

  it("renders every slot and refuses a case that lacks one", () => {
    const template = { templateId: "t1", version: 1, body: "Context:\n{{context}}\n\nQuestion: {{question}}" };
    expect(renderForRecord(template, record({ rawInput: "Why?", rawContext: ["Chunk A", "Chunk B"] }))).toBe(
      "Context:\n[1] Chunk A\n\n[2] Chunk B\n\nQuestion: Why?",
    );
    expect(() => renderForRecord({ templateId: "t1", version: 1, body: "{{receipt_text}}" }, record())).toThrow(PromptRenderError);
    expect(() => renderForRecord({ templateId: "t1", version: 1, body: "{{receipt_text}}" }, record())).toThrow(
      /\{\{receipt_text\}\}/,
    );
  });
});

describe("citations", () => {
  it("numbers chunks", () => {
    expect(numberChunks(["a", "b"])).toBe("[1] a\n\n[2] b");
  });

  it("finds cited sentences and attaches a trailing citation to its sentence", () => {
    const answer =
      "Refunds take 14 days [2]. Shipping is free over $50. [1]\nWe are happy to help. Support never closes [3, 2].";
    expect(citedSentences(answer)).toEqual([
      { sentence: "Refunds take 14 days.", chunks: [2] },
      { sentence: "Shipping is free over $50.", chunks: [1] },
      { sentence: "Support never closes.", chunks: [3, 2] },
    ]);
    expect(citedSentences("No citations here.")).toEqual([]);
  });
});
