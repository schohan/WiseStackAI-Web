import { describe, expect, it } from "vitest";
import { assignModelRanks } from "../../../lib/features/benchmarks/workflows/runs/model-ranking";
import { scoreRecord, validateMetrics } from "../../../lib/features/benchmarks/workflows/runtime/benchmark-engine";
import { criteriaList, makeRecord, normalizeDataset, type NormalizedRecord } from "../../../lib/features/benchmarks/workflows/runtime/dataset-normalizer";
import { JudgeReplyError, passagesFor, scoreJudgeMetrics, type JudgeCaller, type JudgeCompletion } from "../../../lib/features/benchmarks/workflows/runtime/judge-metrics";

/** Answers each judge prompt from simple word overlap, and keeps what it was asked. */
class ScriptedJudge implements JudgeCaller {
  calls: Array<{ system: string; user: string }> = [];

  async completeText({ system, user }: { system: string; user: string }): Promise<JudgeCompletion> {
    this.calls.push({ system, user });
    if (system.includes("Extract atomic factual claims")) {
      const claims = user.includes("24/7") && user.includes("99.9")
        ? ["uptime is 99.9%", "support is 24/7"]
        : user.includes("99.9") ? ["uptime is 99.9%"] : ["unrelated claim"];
      return { text: JSON.stringify({ claims }), tokenCount: 3 };
    }
    if (system.includes("addresses the question")) {
      return { text: JSON.stringify({ relevant: true, reason: "on topic" }), tokenCount: 2 };
    }
    const payload = JSON.parse(user);
    if (system.includes("each passage is relevant")) {
      const verdicts = payload.passages.map((passage: string, index: number) => ({
        passage: index,
        relevant: passage.toLowerCase().includes(payload.question.toLowerCase()),
      }));
      return { text: JSON.stringify({ verdicts }), tokenCount: 4 };
    }
    if (system.includes("cited passages support it")) {
      const verdicts = payload.sentences.map((row: { sentence: string; cited_passages: string[] }) => ({
        sentence: row.sentence,
        supported: row.cited_passages.some((p) => p.toLowerCase().includes(row.sentence.replace(/\.$/, "").toLowerCase())),
      }));
      return { text: JSON.stringify({ verdicts }), tokenCount: 2 };
    }
    if (system.includes("meets each criterion")) {
      const answer = payload.answer.toLowerCase();
      const verdicts = payload.criteria.map((item: string) => ({ criterion: item, met: answer.includes(item.split(" ").at(-1)!.toLowerCase()) }));
      return { text: JSON.stringify({ verdicts }), tokenCount: 7 };
    }
    const evidence = payload.evidence.toLowerCase();
    const verdicts = payload.claims.map((claim: string) => ({ claim, supported: evidence.includes(claim.toLowerCase()) }));
    return { text: JSON.stringify({ verdicts }), tokenCount: 5 };
  }
}

function record(fields: Partial<NormalizedRecord> = {}): NormalizedRecord {
  return makeRecord({
    index: 0,
    input: "What is the SLA?",
    expectedOutput: "",
    reference: "uptime is 99.9%. support is 24/7",
    referenceContexts: ["passage-only-secret uptime is 99.9%"],
    ...fields,
  });
}

const score = (input: Partial<Parameters<typeof scoreJudgeMetrics>[0]> & { caller: JudgeCaller; metrics: string[] }) =>
  scoreJudgeMetrics({ record: record(), actualOutput: "", sharedPassages: false, ...input });

describe("judge metrics", () => {
  it("judges faithfulness against the passages, not the reference", async () => {
    const judge = new ScriptedJudge();
    const result = await score({
      caller: judge,
      record: record({ reference: "reference-secret support is 24/7" }),
      actualOutput: "uptime is 99.9% and support is 24/7",
      metrics: ["faithfulness"],
      sharedPassages: true,
    });
    expect(result.scores.faithfulness).toBe(0.5);
    expect(result.tokens).toBeGreaterThan(0);
    expect(result.evidence.prompt_template_id).toBe("rag-claim-v1");
    const joined = judge.calls.map((call) => call.user).join("\n");
    expect(joined).toContain("passage-only-secret");
    expect(joined).not.toContain("reference-secret");
  });

  it("scores factual correctness as claim F1 against the reference", async () => {
    const judge = new ScriptedJudge();
    const result = await score({ caller: judge, actualOutput: "uptime is 99.9%", metrics: ["factual_correctness"] });
    expect(result.scores.factual_correctness).toBe(0.6667);
    const evidence = result.evidence.metrics.factual_correctness as Record<string, number>;
    expect([evidence.precision, evidence.recall]).toEqual([1, 0.5]);
    expect(judge.calls.map((call) => call.user).join("\n")).not.toContain("passage-only-secret");
  });

  it("shows answer relevancy only the question and the answer", async () => {
    const judge = new ScriptedJudge();
    const result = await score({ caller: judge, actualOutput: "The SLA is 99.9% uptime.", metrics: ["answer_relevancy"], sharedPassages: true });
    expect(result.scores.answer_relevancy).toBe(1);
    expect(JSON.parse(judge.calls[0].user)).toEqual({ question: "What is the SLA?", answer: "The SLA is 99.9% uptime." });
  });

  it("skips retriever metrics when every case shares the passages", async () => {
    const judge = new ScriptedJudge();
    const result = await score({
      caller: judge,
      actualOutput: "uptime is 99.9%",
      metrics: ["contextual_precision", "contextual_recall", "contextual_relevancy"],
      sharedPassages: true,
    });
    expect(result.scores).toEqual({});
    expect(result.tokens).toBe(0);
    expect(judge.calls).toEqual([]);
    expect(result.evidence.metrics.contextual_precision).toEqual({ verdict: "not_scored", reason: "passages are shared across candidates" });
  });

  it("weights contextual precision by passage rank", async () => {
    const result = await score({
      caller: new ScriptedJudge(),
      record: record({ input: "answer", rawInput: "answer", referenceContexts: ["noise", "the answer is here"] }),
      actualOutput: "unused",
      metrics: ["contextual_precision", "contextual_relevancy", "contextual_recall"],
    });
    expect(result.scores.contextual_precision).toBe(0.5);
    expect(result.scores.contextual_relevancy).toBe(0.5);
    expect(result.scores.contextual_recall).toBe(0);
  });

  it("does not score missing judge inputs as zero", () => {
    const { scores } = scoreRecord({ record: makeRecord({ index: 0, input: "question", expectedOutput: "answer" }), actualOutput: "I don't know", actualTools: [], metrics: ["faithfulness", "label_match", "abstention"] });
    expect(scores).toEqual({});
  });
});

describe("citation accuracy", () => {
  const CHUNKS = ["Shipping is free over $50.", "Refunds take 14 days.", "Support is open 24/7."];
  const rag = () => makeRecord({ index: 0, input: "How long do refunds take?", expectedOutput: "", kind: "rag", context: [...CHUNKS] });

  it("scores the share of cited sentences their chunks support", async () => {
    const judge = new ScriptedJudge();
    const result = await score({
      caller: judge,
      record: rag(),
      actualOutput: "Refunds take 14 days [2]. Support is open 24/7 [1]. Extra detail [9].",
      metrics: ["citation_accuracy"],
    });
    // [2] supports, [1] does not, [9] points at no chunk.
    expect(result.scores.citation_accuracy).toBe(0.3333);
    expect((result.evidence.metrics.citation_accuracy as Record<string, number>).invalid_citations).toBe(1);
    expect(judge.calls).toHaveLength(1);
  });

  it("skips answers without citations", async () => {
    const judge = new ScriptedJudge();
    const result = await score({ caller: judge, record: rag(), actualOutput: "Refunds take 14 days.", metrics: ["citation_accuracy"] });
    expect(result.scores).toEqual({});
    expect(result.evidence.metrics.citation_accuracy).toEqual({ verdict: "not_scored", reason: "answer cites no chunks" });
    expect(judge.calls).toHaveLength(0);
  });

  it("judges a RAG case against the chunks the model saw", () => {
    expect(passagesFor({ ...rag(), referenceContexts: [CHUNKS[1]] })).toEqual(CHUNKS);
  });
});

describe("rubric score", () => {
  const vendors = (fields: Partial<NormalizedRecord> = {}) => makeRecord({ index: 0, input: "Compare the two vendors", expectedOutput: "", ...fields });

  it("scores the share of dataset and case criteria met, dataset criteria first", async () => {
    const judge = new ScriptedJudge();
    const result = await score({
      caller: judge,
      record: vendors({ rubric: ["Mentions pricing"] }),
      actualOutput: "Vendor A wins on uptime and support.",
      metrics: ["rubric_score"],
      criteria: ["Covers uptime", "Covers support", "Covers security"],
    });
    expect(result.scores).toEqual({ rubric_score: 0.5 });
    expect(result.tokens).toBe(7);
    const asked = JSON.parse(judge.calls[0].user);
    expect(asked.criteria).toEqual(["Covers uptime", "Covers support", "Covers security", "Mentions pricing"]);
    expect(asked.question).toBe("Compare the two vendors");
    const rubric = result.evidence.metrics.rubric_score as { met: number; criteria: number; verdicts: Array<{ met: boolean }> };
    expect([rubric.met, rubric.criteria]).toEqual([2, 4]);
    expect(rubric.verdicts.map((row) => row.met)).toEqual([true, true, false, false]);
  });

  it("judges a repeated criterion once", async () => {
    const judge = new ScriptedJudge();
    const result = await score({ caller: judge, record: vendors({ rubric: ["Covers uptime"] }), actualOutput: "uptime", metrics: ["rubric_score"], criteria: ["Covers uptime"] });
    expect(result.scores).toEqual({ rubric_score: 1 });
    expect(JSON.parse(judge.calls[0].user).criteria).toEqual(["Covers uptime"]);
  });

  it.each([
    ["An answer", [], "no criteria"],
    ["   ", ["Covers uptime"], "missing answer"],
  ])("is not scored for %j", async (output, criteria, reason) => {
    const judge = new ScriptedJudge();
    const result = await score({ caller: judge, record: vendors(), actualOutput: output as string, metrics: ["rubric_score"], criteria: criteria as string[] });
    expect(result.scores).toEqual({});
    expect(judge.calls).toEqual([]);
    expect(result.evidence.metrics.rubric_score).toEqual({ verdict: "not_scored", reason });
  });

  it("rejects verdicts that don't match the criteria", async () => {
    const short: JudgeCaller = { completeText: async () => ({ text: JSON.stringify({ verdicts: [{ met: true }] }), tokenCount: 1 }) };
    await expect(score({ caller: short, record: vendors(), actualOutput: "answer", metrics: ["rubric_score"], criteria: ["One", "Two"] })).rejects.toThrow(
      new JudgeReplyError("judge verdicts did not match the criteria"),
    );
  });

  it("reads criteria from lines and lists", () => {
    expect(criteriaList("- Cites sources\n* Covers risks\n\n1. Under 500 words\n- cites sources")).toEqual(["Cites sources", "Covers risks", "Under 500 words"]);
    expect(criteriaList(["  Names the winner ", 3, ""])).toEqual(["Names the winner"]);
    expect(criteriaList(null)).toEqual([]);
    expect(criteriaList(Array.from({ length: 40 }, (_, n) => `Criterion ${n}`))).toHaveLength(25);
  });

  it("reads a case's rubric and accepts rubric_score", () => {
    const { records } = normalizeDataset({
      samples: [{ id: "r1", kind: "text_generation", input: "Research the EU AI Act", expected: { type: "equals", value: "" }, environment: {}, metadata: {}, tags: [], rubric: "Names the risk tiers\nCites the official text" }],
    });
    expect(records[0].rubric).toEqual(["Names the risk tiers", "Cites the official text"]);
    expect(() => validateMetrics(["rubric_score"], [vendors()])).not.toThrow();
  });

  it("ranks criteria met above other scores, and factual correctness then cost", () => {
    expect(assignModelRanks([
      { modelId: "a", scores: { rubric_score: 0.6, factual_correctness: 1 }, cost: 0, latencyMs: 0 },
      { modelId: "b", scores: { rubric_score: 0.9, factual_correctness: 0.2 }, cost: 0, latencyMs: 0 },
    ]).map((row) => [row.modelId, row.rank])).toEqual([["b", 1], ["a", 2]]);
    expect(assignModelRanks([
      { modelId: "a", scores: { factual_correctness: 0.4, faithfulness: 1 }, cost: 0.1, latencyMs: 10 },
      { modelId: "b", scores: { factual_correctness: 0.9, faithfulness: 0 }, cost: 5, latencyMs: 10 },
      { modelId: "judge", scores: { factual_correctness: 1 }, cost: 0, latencyMs: 1 },
    ], "judge").map((row) => [row.modelId, row.rank])).toEqual([["b", 1], ["a", 2], ["judge", 0]]);
  });
});
