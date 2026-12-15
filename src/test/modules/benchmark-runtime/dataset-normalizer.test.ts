import { describe, expect, it } from "vitest";
import {
  makeRecord,
  normalizeDataset,
  retrievedContextTexts,
  userQueryText,
  validateRecords,
} from "../../../lib/features/benchmarks/workflows/runtime/dataset-normalizer";

function testCase(kind: string, overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: `${kind}-case`,
    kind,
    input: "Hello",
    context: { document: "ctx" },
    expected: { type: "equals", value: "World" },
    environment: { locale: "en" },
    metadata: { source: "test" },
    tags: ["smoke"],
    sourceFile: "fixture.json",
    ...overrides,
  };
}

describe("normalizeDataset", () => {
  it("keeps the typed case fields", () => {
    const { records } = normalizeDataset({ samples: [testCase("text_generation")] });
    expect(records).toHaveLength(1);
    const [record] = records;
    expect(record.input).toBe("Hello");
    expect(record.expectedOutput).toBe("World");
    expect(record.context).toEqual(['{"document":"ctx"}']);
    expect(record.id).toBe("text_generation-case");
    expect(record.kind).toBe("text_generation");
    expect(record.rawInput).toBe("Hello");
    expect(record.rawExpected).toEqual({ type: "equals", value: "World" });
    expect(record.rawContext).toEqual({ document: "ctx" });
    expect(record.environment).toEqual({ locale: "en" });
    expect(record.metadata).toEqual({ source: "test" });
    expect(record.tags).toEqual(["smoke"]);
    expect(record.sourceFile).toBe("fixture.json");
  });

  it("reads the expected text of every text case kind", () => {
    const { records } = normalizeDataset({
      samples: [
        testCase("text_generation"),
        testCase("chat", { expected: { type: "contains", value: ["Hello", "World"] } }),
        testCase("rag", { expected: { type: "matches", pattern: "World" } }),
        testCase("structured_output", { expected: { type: "json_schema", schema: { type: "object" } } }),
      ],
    });
    expect(records.map((record) => record.expectedOutput)).toEqual(["World", "Hello\nWorld", "World", '{"type":"object"}']);
  });

  it("exposes a RAG case's query and retrieved chunks", () => {
    const { records } = normalizeDataset({
      samples: [
        testCase("rag", {
          input: {
            query: "What is the electronics return window?",
            retrieved_contexts: [
              { id: "e", source: "Electronics Returns", content: "Electronics can be returned within 14 days of purchase." },
              { id: "s", source: "Standard Returns", content: "Standard items have a 30-day return policy." },
            ],
          },
          expected: { type: "equals", value: { text: "Within 14 days.", citations: ["e"] } },
        }),
      ],
    });
    const [record] = records;
    expect(userQueryText(record)).toBe("What is the electronics return window?");
    const texts = retrievedContextTexts(record);
    expect(texts).toHaveLength(2);
    expect(texts[0].startsWith("[Electronics Returns]")).toBe(true);
    expect(texts[0]).toContain("14 days");
    expect(texts[1]).toContain("30-day");
    expect(record.reference).toBe("Within 14 days.");
  });

  it("reads an agent case's expected tool calls", () => {
    const { records } = normalizeDataset({
      samples: [
        testCase("agent", {
          expected: { type: "equals", value: { expected_tools: [{ tool_name: "search", arguments: { q: "cats" } }] } },
        }),
      ],
    });
    expect(records[0].expectedTools).toEqual([{ toolName: "search", arguments: { q: "cats" } }]);
  });

  it("skips legacy and invalid cases with a warning each", () => {
    const dataset = normalizeDataset({
      samples: [
        { input: "legacy", expected_output: "not accepted" },
        testCase("unknown"),
        testCase("agent"),
        testCase("chat", { tags: [""] }),
      ],
    });
    expect(dataset.records).toEqual([]);
    expect(dataset.warnings).toHaveLength(4);
  });

  it("skips a repeated case id and keeps file references", () => {
    const dataset = normalizeDataset({
      samples: [
        testCase("chat", { files: [{ fileId: "f1", mimeType: "image/png", name: "r.png" }, { name: "x" }] }),
        testCase("chat"),
      ],
    });
    expect(dataset.records).toHaveLength(1);
    expect(dataset.records[0].files).toEqual([{ name: "r.png", mimeType: "image/png", fileId: "f1" }]);
    expect(dataset.warnings).toEqual(["sample at index 1 has duplicate id"]);
  });

  it("flags empty input", () => {
    const { records } = normalizeDataset({ samples: [testCase("text_generation", { input: "  " })] });
    const issues = validateRecords(records);
    expect(issues).toEqual([{ recordIndex: 0, code: "empty_input", message: "Record input is empty" }]);
  });

  it("builds records with defaults", () => {
    expect(makeRecord({ index: 2, input: "x", expectedOutput: "y" }).expectedTools).toEqual([]);
  });
});
