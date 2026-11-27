import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "./golden-dataset.service";
import { presentSample } from "./dataset-profile";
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
