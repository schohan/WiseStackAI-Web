import { describe, expect, it } from "vitest";
import type { GoldenDatasetSample } from "../../../golden-datasets/workflows/datasets/golden-dataset.schema";
import { datasetRunFacts } from "./dataset-run-facts";

function sample(index: number, patch: Partial<GoldenDatasetSample> = {}): GoldenDatasetSample {
  return {
    id: `case-${index}`,
    kind: "text_generation",
    input: "hi",
    expected: { type: "equals", value: "bye" },
    environment: {},
    metadata: {},
    tags: [],
    ...patch,
  } as GoldenDatasetSample;
}

const cases = Array.from({ length: 25 }, (_, index) => sample(index));

describe("datasetRunFacts", () => {
  it("says why a score can't be given, without stopping other scores", () => {
    const { all } = datasetRunFacts({ taskType: "custom" }, cases);
    expect(all.problem).toBeNull();
    expect(all.blockedMetrics.rubric_score).toContain("no criteria");
    expect(all.blockedMetrics.field_accuracy).toContain("no fields");
    expect(datasetRunFacts({ criteria: ["Is polite"] }, cases).all.blockedMetrics).not.toHaveProperty("rubric_score");
  });

  it("stops a field extraction dataset without fields, as the run does", () => {
    expect(datasetRunFacts({ taskType: "field_extraction" }, cases).all.problem).toContain("no fields");
  });

  it("checks only the first cases for a quick check", () => {
    const mixed = cases.map((item, index) => (index < 20 ? { ...item, rubric: "Is polite" } : item));
    const facts = datasetRunFacts({ taskType: "custom" }, mixed);
    expect(facts.quick.cases).toBe(20);
    expect(facts.quick.blockedMetrics).not.toHaveProperty("rubric_score");
    expect(facts.all.blockedMetrics.rubric_score).toContain("5 of 25");
  });

  it("counts the cases that fill each prompt blank", () => {
    const { all } = datasetRunFacts({}, cases);
    expect(all.slots.input).toBe(25);
  });
});
