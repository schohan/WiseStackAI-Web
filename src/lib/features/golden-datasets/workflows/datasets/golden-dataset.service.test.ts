import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "./golden-dataset.service";
import { DatasetFormatError, type GoldenDatasetCaseKind } from "./golden-dataset.schema";

function testCase(kind: GoldenDatasetCaseKind) {
  return {
    id: `${kind}-case-1`,
    kind,
    input: kind === "chat" ? [{ role: "user", content: "Hello" }] : { prompt: "Hello" },
    context: { source: "knowledge-base" },
    expected: { type: "equals" as const, value: { answer: "Hi" } },
    environment: { model: "test-model", temperature: 0 },
    metadata: { priority: 1, owner: "qa" },
    tags: ["accuracy", kind],
    sourceFile: "fixtures/cases.json",
  };
}

describe("GoldenDatasetService.parseSamples", () => {
  for (const kind of ["text_generation", "chat", "rag", "structured_output", "agent"] as const) {
    it(`accepts canonical ${kind} test cases`, () => {
      expect(GoldenDatasetService.parseSamples([testCase(kind)], "json")).toEqual([testCase(kind)]);
    });
  }

  it("accepts JSONL and identifies physical row errors", () => {
    const row = JSON.stringify(testCase("rag"));
    expect(GoldenDatasetService.parseSamples(`\n${row}\n`, "jsonl")[0].kind).toBe("rag");
    expect(() => GoldenDatasetService.parseSamples(`${row}\n{"id":`, "jsonl"))
      .toThrow('JSONL line 2: invalid JSON');
  });

  it("accepts CSV canonical JSON columns", () => {
    const sample = testCase("structured_output");
    const columns = ["id", "kind", "input", "context", "expected", "environment", "metadata", "tags", "sourceFile"];
    const csvValue = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [
      columns.join(","),
      [
        sample.id,
        sample.kind,
        JSON.stringify(sample.input),
        JSON.stringify(sample.context),
        JSON.stringify(sample.expected),
        JSON.stringify(sample.environment),
        JSON.stringify(sample.metadata),
        JSON.stringify(sample.tags),
        sample.sourceFile!,
      ].map(csvValue).join(","),
    ].join("\n");

    expect(GoldenDatasetService.parseSamples(csv, "csv")).toEqual([sample]);
  });

  it.each([
    [{ ...testCase("text_generation"), id: "has space" }, '"id" must be a stable identifier'],
    [{ ...testCase("chat"), kind: "completion" }, '"kind" must be one of'],
    [{ ...testCase("rag"), expected: { type: "matches", pattern: "[" } }, "invalid regular expression"],
    [{ ...testCase("agent"), tags: [""] }, '"tags" must be an array of non-empty strings'],
    [{ ...testCase("structured_output"), extra: true }, 'unknown field "extra"'],
    [{ ...testCase("text_generation"), input: Number.POSITIVE_INFINITY }, '"input" must be JSON-safe'],
  ])("rejects invalid canonical JSON rows", (row, message) => {
    expect(() => GoldenDatasetService.parseSamples([row], "json")).toThrow(message);
  });

  it("rejects duplicate IDs and malformed CSV rows with row-level errors", () => {
    const sample = testCase("agent");
    expect(() => GoldenDatasetService.parseSamples([sample, sample], "json"))
      .toThrow('JSON row 2: duplicate id "agent-case-1"');
    expect(() => GoldenDatasetService.parseSamples(
      "id,kind,input,expected,environment,metadata,tags\ncase,text_generation,{}, {}, {}, {}, []",
      "csv",
    )).toThrow("CSV row 2");
  });

  it("uses DatasetFormatError for invalid inputs", () => {
    expect(() => GoldenDatasetService.parseSamples({}, "json")).toThrow(DatasetFormatError);
  });
});
