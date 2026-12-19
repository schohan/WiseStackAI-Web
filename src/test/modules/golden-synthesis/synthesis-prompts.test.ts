import { describe, expect, it } from "vitest";
import type { DatasetField } from "../../../lib/dataset-task-types";
import {
  ModelReplyError,
  casePrompt,
  criteriaPrompt,
  mockCases,
  mockCriteria,
  mockFields,
  parseCases,
  parseCriteria,
  parseFields,
  parseGoldens,
  parseTaskGoldens,
  prefillPrompt,
} from "../../../lib/features/golden-synthesis/workflows/synthesis/synthesis-prompts";

const fenced = (value: unknown) => "```json\n" + JSON.stringify(value) + "\n```";
const FIELDS: DatasetField[] = [
  { name: "total", type: "money" },
  { name: "line_items", type: "list" },
];

describe("case drafts", () => {
  it("prompts with the example, its context and the count", () => {
    const prompt = casePrompt("Summarize this ticket", "Ticket #4: refund", "Summarize", 3);
    expect(prompt).toContain("Summarize this ticket");
    expect(prompt).toContain("Ticket #4: refund");
    expect(prompt).toContain("Write 3 NEW inputs");
    expect(prompt).toContain('{"cases"');
    expect(prompt).not.toContain("already written");
  });

  it("lists the cases already written", () => {
    expect(casePrompt("Ask", undefined, undefined, 3, ["Ask about Peru"])).toMatch(/already written, not to be repeated[^]*- Ask about Peru/);
  });

  it("reads fenced JSON, skips blank cases and caps the count", () => {
    const reply = fenced({
      cases: [
        { input: "A", expected: "1" },
        { input: " ", expected: "x" },
        { input: "B", expected: "2" },
        { input: "C", expected: "3" },
      ],
    });
    expect(parseCases(reply, 2)).toEqual([
      { input: "A", expectedOutput: "1" },
      { input: "B", expectedOutput: "2" },
    ]);
  });

  it.each(["not json", JSON.stringify({ cases: [] }), JSON.stringify({ other: 1 }), JSON.stringify({ cases: [{ input: "A" }] })])(
    "rejects a bad reply: %s",
    (reply) => {
      expect(() => parseCases(reply, 3)).toThrow(ModelReplyError);
    },
  );

  it("mocks the same cases every time", () => {
    expect(mockCases("Ask\nmore", 2)).toEqual(mockCases("Ask\nmore", 2));
    expect(mockCases("Ask\nmore", 2)[0]!.input).toBe("Variation 1 of: Ask");
  });
});

describe("criteria drafts", () => {
  it("prompts with the user's words and task", () => {
    const prompt = criteriaPrompt("Cites every price", "Research or long report");
    expect(prompt).toContain("Cites every price");
    expect(prompt).toContain("Research or long report");
    expect(prompt).toContain('{"criteria"');
  });

  it("reads fenced JSON and drops list markers and repeats", () => {
    const reply = fenced({ criteria: ["- Names three vendors", "Cites sources", "cites sources", "Under 800 words"] });
    expect(parseCriteria(reply)).toEqual(["Names three vendors", "Cites sources", "Under 800 words"]);
  });

  it.each(["not json", JSON.stringify({ criteria: ["Only one"] }), JSON.stringify({ other: [] })])("rejects a thin or bad reply: %s", (reply) => {
    expect(() => parseCriteria(reply)).toThrow(ModelReplyError);
  });

  it("mocks one criterion per sentence", () => {
    expect(mockCriteria("A. B").slice(0, 2)).toEqual(["Meets this requirement: A", "Meets this requirement: B"]);
  });
});

describe("goldens and image fields", () => {
  it("reads goldens from a list or a {goldens} object", () => {
    const rows = [{ input: "Q1?", expected_output: "A1." }, { input: "", expected_output: "x" }, { input: "Q2?", expected_output: "A2." }];
    expect(parseGoldens(JSON.stringify(rows), 5)).toEqual([
      { input: "Q1?", expectedOutput: "A1." },
      { input: "Q2?", expectedOutput: "A2." },
    ]);
    expect(parseGoldens(fenced({ goldens: rows }), 1)).toHaveLength(1);
    expect(() => parseGoldens("[]", 2)).toThrow(ModelReplyError);
  });

  it("keeps each question with its own task when one is missing", () => {
    const q = (task: number | undefined, input: string) => ({ ...(task ? { task } : {}), input, expected_output: "A." });
    const inputs = (rows: unknown[]) => parseTaskGoldens(JSON.stringify(rows), 3).map((golden) => golden?.input ?? null);
    expect(inputs([q(1, "Q1?"), q(3, "Q3?")])).toEqual(["Q1?", null, "Q3?"]);
    expect(inputs([q(1, "Q1?"), q(2, ""), q(3, "Q3?"), q(9, "Q9?")])).toEqual(["Q1?", null, "Q3?"]);
    expect(inputs([q(undefined, "Q1?"), q(undefined, ""), q(undefined, "Q3?")])).toEqual(["Q1?", null, "Q3?"]);
    expect(() => inputs([])).toThrow(ModelReplyError);
  });

  it("lists each field with its format", () => {
    const prompt = prefillPrompt("Read the receipt.", FIELDS);
    expect(prompt.startsWith("Read the receipt.")).toBe(true);
    expect(prompt).toContain("- total: an amount as printed");
    expect(prompt).toContain("- line_items: a list");
    expect(prompt).toContain("JSON object");
  });

  it("keeps the schema's keys, with null for a field the document doesn't show", () => {
    const reply = 'Sure!\n```json\n{"total": "$4.00", "line_items": null, "store": "x"}\n```';
    expect(parseFields(reply, FIELDS)).toEqual({ total: "$4.00", line_items: null });
    expect(() => parseFields("no json here", FIELDS)).toThrow(ModelReplyError);
  });

  it("mocks stable, typed field values", () => {
    const values = mockFields(FIELDS, "f1");
    expect(values).toEqual(mockFields(FIELDS, "f1"));
    expect(String(values.total).startsWith("$")).toBe(true);
    expect(values.line_items).toHaveLength(2);
  });
});
