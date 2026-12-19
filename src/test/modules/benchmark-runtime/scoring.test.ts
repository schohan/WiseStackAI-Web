import { describe, expect, it } from "vitest";
import { rankingQuality } from "../../../lib/features/benchmarks/workflows/runs/model-ranking";
import {
  aggregateScores,
  MetricValidationError,
  ROUTING_METRICS,
  scoreRecord,
  validateMetrics,
} from "../../../lib/features/benchmarks/workflows/runtime/benchmark-engine";
import { makeRecord, normalizeDataset, type ExpectedToolCall, type NormalizedRecord } from "../../../lib/features/benchmarks/workflows/runtime/dataset-normalizer";
import {
  dateCandidates,
  fieldMatches,
  listF1,
  parseFieldSchema,
  parseJsonObject,
  scoreFields,
  type FieldSpec,
} from "../../../lib/features/benchmarks/workflows/runtime/field-scoring";
import { rankCorpus, scoreRetrieval } from "../../../lib/features/benchmarks/workflows/runtime/retrieval-scoring";

function record(input: string, expectedOutput: string, fields: Partial<NormalizedRecord> = {}): NormalizedRecord {
  return makeRecord({ index: 0, input, expectedOutput, ...fields });
}

function withTools(tools: ExpectedToolCall[]): NormalizedRecord {
  return record("do task", "ignored", { expectedTools: tools });
}

const TOOL_METRICS = ["tool_accuracy", "completion_rate", "task_success_rate"];

describe("field scoring", () => {
  const RECEIPT: FieldSpec[] = [
    { name: "merchant", type: "text" },
    { name: "date", type: "date" },
    { name: "total", type: "money" },
    { name: "line_items", type: "list" },
  ];
  const EXPECTED = {
    merchant: "Blue Bottle Coffee",
    date: "2026-03-04",
    total: "12.50",
    line_items: [{ name: "Latte", price: 5.5 }, { name: "Croissant", price: 7 }],
  };

  it("skips bad schema entries and defaults the type", () => {
    expect(parseFieldSchema([{ name: "total", type: "money" }, { name: "note", type: "weird" }, { type: "date" }, "x"])).toEqual([
      { name: "total", type: "money" },
      { name: "note", type: "text" },
    ]);
    expect(parseFieldSchema(null)).toEqual([]);
  });

  it("finds JSON inside fences and prose", () => {
    expect(parseJsonObject('Here you go:\n```json\n{"total": 5}\n```')).toEqual({ total: 5 });
    expect(parseJsonObject('The answer is {"total": 5}.')).toEqual({ total: 5 });
    expect(parseJsonObject("no json")).toBeNull();
  });

  it("normalizes money, numbers, text and dates", () => {
    expect(fieldMatches("money", "12.50", "$12.5")).toBe(true);
    expect(fieldMatches("money", "1,234.56", "1.234,56 EUR")).toBe(true);
    expect(fieldMatches("money", "12,50", "12.50")).toBe(true);
    expect(fieldMatches("money", "12.50", "12.05")).toBe(false);
    expect(fieldMatches("number", "3", 3.0)).toBe(true);
    expect(fieldMatches("text", "Blue Bottle Coffee", "  blue bottle coffee. ")).toBe(true);
    expect(fieldMatches("date", "2026-03-04", "March 4, 2026")).toBe(true);
    expect(fieldMatches("date", "2026-03-04", "4 Mar 2026")).toBe(true);
    expect(fieldMatches("date", "2026-03-04", "04-Mar-2026")).toBe(true);
    expect(fieldMatches("date", "2026-03-04", "20260304")).toBe(true);
    // Ambiguous numeric dates count when either reading matches.
    expect(fieldMatches("date", "2026-03-04", "04/03/2026")).toBe(true);
    expect(fieldMatches("date", "2026-03-04", "03/04/2026")).toBe(true);
    expect(dateCandidates("31/01/2026")).toEqual(new Set(["2026-01-31"]));
    expect(dateCandidates("2026-02-30")).toEqual(new Set());
  });

  it("matches list items after normalizing", () => {
    expect(listF1(["a", "b"], ["B", "a"])).toBe(1);
    expect(listF1([{ name: "Latte", price: 5.5 }], [{ price: "5.50", name: "latte" }])).toBe(1);
    expect(listF1(["a", "b"], ["a"])).toBe(0.6667);
    expect(listF1([], [])).toBe(1);
    expect(listF1(["a"], [])).toBe(0);
  });

  it("scores each field and the overall accuracy", () => {
    const answer =
      '```json\n{"merchant": "BLUE BOTTLE COFFEE", "date": "04/03/2026", "total": "$12.50", "line_items": [{"name": "Latte", "price": "5.50"}]}\n```';
    expect(scoreFields(RECEIPT, EXPECTED, answer)).toEqual({
      "field:merchant": 1,
      "field:date": 1,
      "field:total": 1,
      "field:line_items": 0,
      field_accuracy: 0.75,
      line_item_f1: 0.6667,
    });
  });

  it("counts only the fields a case expects", () => {
    expect(scoreFields(RECEIPT, { total: "9.99" }, '{"total": 9.99, "merchant": "x"}')).toEqual({ "field:total": 1, field_accuracy: 1 });
    expect(scoreFields(RECEIPT, "not json", '{"total": 1}')).toEqual({});
    expect(scoreFields([], EXPECTED, "{}")).toEqual({});
  });

  it("marks an invented value wrong when the field should be blank", () => {
    const blank = { total: null, line_items: [] };
    expect(scoreFields(RECEIPT, blank, '{"total": null}')).toMatchObject({ "field:total": 1, "field:line_items": 1, field_accuracy: 1 });
    expect(scoreFields(RECEIPT, blank, '{"total": "$5.00", "line_items": []}')).toMatchObject({ "field:total": 0, "field:line_items": 1, field_accuracy: 0.5 });
  });

  it("adds field scores to a case and carries per-field keys into the summary", () => {
    const receipt = record("Receipt text", '{"merchant": "Blue Bottle Coffee", "total": "12.50"}', {
      kind: "structured_output",
      rawExpected: { type: "equals", value: { merchant: "Blue Bottle Coffee", total: "12.50" } },
    });
    const fields: FieldSpec[] = [{ name: "merchant", type: "text" }, { name: "total", type: "money" }];
    const good = scoreRecord({ record: receipt, actualOutput: '{"merchant": "blue bottle coffee", "total": 12.5}', actualTools: [], metrics: ["field_accuracy"], fieldSchema: fields });
    expect(good.scores).toEqual({ "field:merchant": 1, "field:total": 1, field_accuracy: 1 });
    const half = scoreRecord({ record: receipt, actualOutput: '{"merchant": "Peet\'s", "total": 12.5}', actualTools: [], metrics: ["field_accuracy"], fieldSchema: fields });
    expect(aggregateScores([good, half], ["field_accuracy"])).toEqual({ field_accuracy: 0.75, "field:merchant": 0.5, "field:total": 1 });
  });

  it("scores nothing for field metrics without a schema", () => {
    const score = scoreRecord({ record: record("x", '{"total": 1}'), actualOutput: '{"total": 1}', actualTools: [], metrics: ["field_accuracy"] });
    expect(score).toEqual({ scores: {}, matchedTools: 0, expectedTools: 0 });
  });

  it("ranks on field accuracy and ignores per-field keys", () => {
    expect(rankingQuality({ field_accuracy: 0.8, "field:total": 0, formatCompliance: 1 })).toBe(0.8);
    expect(rankingQuality({ formatCompliance: 1, "field:total": 0 })).toBe(1);
  });
});

describe("benchmark engine", () => {
  it("scores text by token overlap", () => {
    const score = scoreRecord({ record: record("What is 2+2?", "four"), actualOutput: "the answer is four", actualTools: [], metrics: ["accuracy", "completeness", "output_presence"] });
    expect(score.scores.accuracy).toBeGreaterThan(0);
    expect(score.scores.completeness).toBe(score.scores.accuracy);
    expect(score.scores.output_presence).toBe(1);
  });

  it("requires valid JSON of the expected type for format compliance", () => {
    const json = record("Return JSON", '{"answer": "four"}');
    const score = (output: string) => scoreRecord({ record: json, actualOutput: output, actualTools: [], metrics: ["formatCompliance"] }).scores.formatCompliance;
    expect(score('{"answer": 4}')).toBe(1);
    expect(score("answer: 4")).toBe(0);
    expect(score('["four"]')).toBe(0);
  });

  it.each([
    ['{"queue":"subscriptions","topic":"billing"}', [1, 1, 1, 1]],
    ['{"topic":"billing","queue":"payments"}', [1, 0, 0, 1]],
    ['{"topic":"Billing","queue":"subscriptions"}', [0, 1, 0, 1]],
    ['{"topic":"billing"}', [0, 0, 0, 0]],
    ['{"topic":"billing","queue":"subscriptions","queue":"payments"}', [0, 0, 0, 0]],
    ['["billing","subscriptions"]', [0, 0, 0, 0]],
    ["billing / subscriptions", [0, 0, 0, 0]],
  ])("routes %s", (output, expected) => {
    const ticket = record("route a ticket", '{"topic":"billing","queue":"subscriptions"}', { kind: "structured_output" });
    const { scores } = scoreRecord({ record: ticket, actualOutput: output as string, actualTools: [], metrics: [...ROUTING_METRICS] });
    expect([scores.routing_topic_match, scores.routing_queue_match, scores.routing_ticket_pass, scores.routing_valid_output]).toEqual(expected);
  });

  it("needs a reference topic and queue for routing metrics", () => {
    const ticket = record("route a ticket", '{"topic":"billing"}', { kind: "structured_output" });
    expect(() => validateMetrics([...ROUTING_METRICS], [ticket])).toThrow(/topic.*queue/);
  });

  const expectedTools: ExpectedToolCall[] = [
    { toolName: "search", arguments: { q: "a" } },
    { toolName: "summarize", arguments: {} },
  ];
  const swapped: ExpectedToolCall[] = [expectedTools[1], expectedTools[0]];

  it("needs the right order in ordered matching", () => {
    const { scores } = scoreRecord({ record: withTools(expectedTools), actualOutput: "done", actualTools: swapped, metrics: TOOL_METRICS, matchingMode: "ordered" });
    expect(scores.tool_accuracy).toBeLessThan(1);
    expect(scores.task_success_rate).toBe(0);
  });

  it("ignores order in flexible matching", () => {
    const { scores, matchedTools } = scoreRecord({ record: withTools(expectedTools), actualOutput: "done", actualTools: swapped, metrics: TOOL_METRICS, matchingMode: "flexible" });
    expect(scores.tool_accuracy).toBe(1);
    expect(scores.task_success_rate).toBe(1);
    expect(matchedTools).toBe(2);
  });

  it("matches tool arguments as text", () => {
    const tools: ExpectedToolCall[] = [{ toolName: "lookup", arguments: { id: 5 } }];
    const { scores } = scoreRecord({ record: withTools(tools), actualOutput: "", actualTools: [{ toolName: "lookup", arguments: { id: "5" } }], metrics: TOOL_METRICS });
    expect(scores.task_success_rate).toBe(1);
  });

  it("needs every tool for task success", () => {
    const { scores } = scoreRecord({ record: withTools([expectedTools[0]]), actualOutput: "", actualTools: [], metrics: TOOL_METRICS });
    expect(scores.completion_rate).toBe(0);
    expect(scores.task_success_rate).toBe(0);
  });

  it("rejects an unknown metric", () => {
    expect(() => scoreRecord({ record: record("x", "answer"), actualOutput: "answer", actualTools: [], metrics: ["made_up"] })).toThrow(/unsupported benchmark metric.*made_up/);
  });

  it.each([
    [record("x", "answer"), "tool_accuracy", "no expected tool calls"],
    [withTools([{ toolName: "search", arguments: {} }]), "accuracy", "expects tool calls"],
    [record("x", "plain answer"), "formatCompliance", "not JSON"],
  ])("rejects an inapplicable metric (%#)", (rec, metric, reason) => {
    expect(() => scoreRecord({ record: rec as NormalizedRecord, actualOutput: "answer", actualTools: [], metrics: [metric as string] })).toThrow(
      new RegExp(reason as string),
    );
    expect(() => validateMetrics([metric as string], [rec as NormalizedRecord])).toThrow(MetricValidationError);
  });

  it("scores label match and abstention only when the case has them", () => {
    const labelled = record("x", "y", { expectedLabels: { topic: "Billing", priority: "high" } });
    expect(scoreRecord({ record: labelled, actualOutput: "billing issue", actualTools: [], metrics: ["label_match"] }).scores).toEqual({ label_match: 0.5 });
    const unanswerable = record("x", "y", { answerable: false });
    expect(scoreRecord({ record: unanswerable, actualOutput: "I don't know.", actualTools: [], metrics: ["abstention"] }).scores).toEqual({ abstention: 1 });
    expect(scoreRecord({ record: record("x", "y"), actualOutput: "z", actualTools: [], metrics: ["abstention"] }).scores).toEqual({});
  });

  it("averages record scores", () => {
    const first = scoreRecord({ record: record("x", "a"), actualOutput: "a", actualTools: [], metrics: ["accuracy"] });
    const second = scoreRecord({ record: { ...record("y", "b"), index: 1 }, actualOutput: "c", actualTools: [], metrics: ["accuracy"] });
    expect(aggregateScores([first, second], ["accuracy"])).toEqual({ accuracy: 0.5 });
  });
});

describe("retrieval scoring", () => {
  const CORPUS = [
    { id: "refunds", text: "Refunds are issued to the original card within five business days." },
    { id: "shipping", text: "Standard shipping takes three to seven days." },
  ];
  const retrievalCase = (id: string, overrides: Record<string, unknown> = {}) => ({
    id,
    kind: "retrieval",
    input: { query: "How long do refunds take?" },
    context: { corpus: CORPUS },
    expected: { type: "equals", value: { relevant_ids: ["refunds"] } },
    environment: {},
    metadata: {},
    tags: ["retrieval"],
    ...overrides,
  });

  it("scores recall, MRR and nDCG with binary relevance", () => {
    expect(scoreRetrieval(["a"], ["a", "b", "c"])).toEqual({ recall_at_5: 1, mrr: 1, ndcg_at_5: 1 });
    const second = scoreRetrieval(["b"], ["a", "b", "c"]);
    expect(second.mrr).toBe(0.5);
    expect(second.ndcg_at_5).toBeCloseTo(0.6309, 4);
    expect(scoreRetrieval(["a", "z"], ["a", "b"]).recall_at_5).toBe(0.5);
    expect(scoreRetrieval(["z"], ["a", "b", "c", "d", "e", "z"])).toEqual({ recall_at_5: 0, mrr: 0.1667, ndcg_at_5: 0 });
    expect(scoreRetrieval(["a"], [])).toEqual({ recall_at_5: 0, mrr: 0, ndcg_at_5: 0 });
  });

  it("ranks by cosine and keeps corpus order on ties", () => {
    expect(rankCorpus([1, 0], [["x", [0, 1]], ["y", [1, 0.1]], ["z", [0, 1]]])).toEqual(["y", "x", "z"]);
  });

  it("reads retrieval cases and rejects broken ones", () => {
    const dataset = normalizeDataset({
      samples: [
        retrievalCase("ok"),
        retrievalCase("unknown-id", { expected: { type: "equals", value: { relevant_ids: ["nope"] } } }),
        retrievalCase("no-corpus", { context: {} }),
        retrievalCase("no-query", { input: { text: "q" } }),
      ],
    });
    expect(dataset.records.map((r) => r.id)).toEqual(["ok"]);
    expect(dataset.records[0].relevantIds).toEqual(["refunds"]);
    expect(dataset.records[0].corpus.map(([id]) => id)).toEqual(["refunds", "shipping"]);
    expect(dataset.warnings).toHaveLength(3);
  });

  it("applies retrieval metrics to retrieval cases only", () => {
    const [retrieval] = normalizeDataset({ samples: [retrievalCase("r")] }).records;
    expect(() => validateMetrics(["recall_at_5", "mrr", "ndcg_at_5"], [retrieval])).not.toThrow();
    expect(() => validateMetrics(["accuracy"], [retrieval])).toThrow(/retrieval cases are scored/);
    expect(() => validateMetrics(["mrr"], [record("hi", "hello", { kind: "text_generation" })])).toThrow(/only retrieval cases/);
    const { scores } = scoreRecord({ record: retrieval, actualOutput: '["refunds","shipping"]', actualTools: [], metrics: ["mrr", "output_presence"] });
    expect(scores).toEqual({ mrr: 1, output_presence: 1 });
  });
});
