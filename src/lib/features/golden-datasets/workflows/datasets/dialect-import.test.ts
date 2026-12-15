import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "./golden-dataset.service";
import { presentSample } from "./dataset-profile";
import { metricPackForFamily } from "./dataset-metrics";
import type { GoldenDatasetSample } from "./golden-dataset.schema";

const fixtureDir = join(dirname(fileURLToPath(import.meta.url)), "fixtures");

function fixture(name: string): unknown[] {
  return JSON.parse(readFileSync(join(fixtureDir, name), "utf8")) as unknown[];
}

describe("dialect import", () => {
  it("normalizes a DeepEval golden", () => {
    const [sample] = GoldenDatasetService.parseSamples(fixture("deepeval-golden.json"), "json");
    expect(sample.kind).toBe("rag");
    expect(sample.input).toBe("What if these shoes don't fit?");
    expect(sample.reference).toBe("You're eligible for a 30 day refund at no extra cost.");
    expect(sample.referenceContexts).toEqual([
      "All customers are eligible for a 30 day full refund at no extra cost.",
    ]);
    expect(sample.sourceDialect).toBe("deepeval");
  });

  it("normalizes a DeepEval conversational golden as multi-turn", () => {
    const [sample] = GoldenDatasetService.parseSamples(fixture("deepeval-conversational-golden.json"), "json");
    expect(sample.scenario).toBe("User wants to cancel their subscription.");
    expect(sample.expectedOutcome).toBe("The plan is cancelled and the user receives a confirmation.");
    const prepared = GoldenDatasetService.prepareStoredSamples([sample]);
    expect(prepared.profile.family).toBe("conversation");
    expect(prepared.profile.turnMode).toBe("multi");
    expect(prepared.profile.reviewStatus).toBe("unreviewed");
    expect(prepared.samples[0].sourceDialect).toBeUndefined();
  });

  it("normalizes a Ragas single-turn sample and keeps the response as an observation", () => {
    const [sample] = GoldenDatasetService.parseSamples(fixture("ragas-single-turn.json"), "json");
    expect(sample.kind).toBe("rag");
    expect(sample.input).toBe("What is the capital of France?");
    expect(sample.reference).toBe("Paris");
    expect(sample.referenceContexts).toEqual(["Paris is the capital of France."]);
    expect(sample.rubric).toContain("Paris");
    expect(sample.observation?.response).toBe("Paris");
    expect(sample.observation?.retrievedContexts).toEqual(["Paris is the capital of France."]);
    expect(sample.sourceDialect).toBe("ragas");
  });

  it("normalizes a Ragas multi-turn sample", () => {
    const [sample] = GoldenDatasetService.parseSamples(fixture("ragas-multi-turn.json"), "json");
    expect(sample.kind).toBe("agent");
    expect(sample.expectedTools?.[0]?.name).toBe("search_flights");
    expect(sample.expectedOutcome).toBe("A flight to Paris is booked.");
    expect(GoldenDatasetService.prepareStoredSamples([sample]).profile.family).toBe("agent");
  });

  it("lifts catalog reference passages onto referenceContexts at read time", () => {
    const sample = {
      id: "doc_qa-01",
      kind: "rag",
      input: { query: "What is the SLA?" },
      context: {
        reference_contexts: [{ id: "sla-v4", source: "SLA", content: "99.9% uptime" }],
      },
      expected: { type: "equals", value: { text: "99.9% monthly uptime" } },
      environment: {},
      metadata: {},
      tags: ["doc_qa"],
    } as GoldenDatasetSample;
    const presented = presentSample(sample);
    expect(presented.referenceContexts).toEqual(["[SLA] 99.9% uptime"]);
    expect(presented.reference).toBe("99.9% monthly uptime");
    expect(presented.context).toEqual(sample.context);
  });

  it("rejects a file that mixes families", () => {
    expect(() => GoldenDatasetService.parseSamples([
      { input: "Hello", expected_output: "Hi" },
      { scenario: "Cancel", expected_outcome: "Cancelled" },
    ], "json")).toThrow(/mixes families/);
  });
});

describe("production log import", () => {
  it("turns each logged request into a rag case that replays the same chunks", () => {
    const rows = GoldenDatasetService.parseSamples(
      [
        { query: "How long do refunds take?", retrieved_chunks: ["Refunds take 14 days.", "Shipping is free."], answer: "14 days." },
        { query: "Is support 24/7?", retrieved_chunks: ["Support is open 24/7."] },
      ],
      "json",
      "production_logs",
    );
    expect(rows[0]).toMatchObject({
      kind: "rag",
      input: "How long do refunds take?",
      context: ["Refunds take 14 days.", "Shipping is free."],
      observation: { retrievedContexts: ["Refunds take 14 days.", "Shipping is free."], response: "14 days." },
      sourceDialect: "production_logs",
    });
    expect(rows[1].observation).toEqual({ retrievedContexts: ["Support is open 24/7."] });
    // Without a reference the query must not stand in for the answer.
    expect(rows[0].expected).toEqual({ type: "contains", value: [] });
    expect(presentSample(rows[0]).reference).toBeUndefined();
    expect(metricPackForFamily("rag", rows)).toEqual(["faithfulness", "answer_relevancy"]);
  });

  it("reads CSV and JSONL file text, splitting chunks on |", () => {
    const csv = 'query,retrieved_chunks,answer\n"Refunds?","Refunds take 14 days.|Shipping is free, always.",14 days\n';
    const [fromCsv] = GoldenDatasetService.parseSamples(csv, "csv", "production_logs");
    expect(fromCsv.context).toEqual(["Refunds take 14 days.", "Shipping is free, always."]);
    const jsonl = '{"question":"Refunds?","contexts":["Refunds take 14 days."]}\n';
    expect(GoldenDatasetService.parseSamples(jsonl, "jsonl", "production_logs")[0].input).toBe("Refunds?");
  });

  it("names the row that has no chunks", () => {
    expect(() =>
      GoldenDatasetService.parseSamples([{ query: "Refunds?" }], "json", "production_logs"),
    ).toThrow(/row 1: missing "retrieved_chunks"/);
  });
});
