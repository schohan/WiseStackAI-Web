import { describe, expect, it } from "vitest";
import { datasetFitsScenario, preselectMetrics, splitDatasetsByFit } from "./scenario-fit";
import { filterScenarios } from "./scenario-api";
import { formatPerKPrice, hasKnownPrice, sortModelRows } from "./model-pricing";

const rag = { id: "DOC_QA", category: "RAG" };
const meeting = { id: "MEETING_ACTION_ITEMS", category: "Multimodal" };

describe("datasets that fit a scenario", () => {
  it("matches the scenario's own sample, or the task type its category implies", () => {
    expect(datasetFitsScenario({ sampleId: "DOC_QA" }, rag)).toBe(true);
    expect(datasetFitsScenario({ taskType: "document_qa" }, rag)).toBe(true);
    expect(datasetFitsScenario({ taskType: "classification" }, rag)).toBe(false);
    expect(datasetFitsScenario({ sampleId: "MEETING_ACTION_ITEMS" }, meeting)).toBe(true);
    // A generation category implies no task type, so only its sample fits.
    expect(datasetFitsScenario({ taskType: "summarization" }, meeting)).toBe(false);
    expect(datasetFitsScenario({ sampleId: "DOC_QA" }, null)).toBe(false);
  });

  it("splits a list into fitting and other datasets, each keeping its order", () => {
    const list = [
      { name: "a", taskType: "classification" },
      { name: "b", taskType: "document_qa" },
      { name: "c" },
      { name: "d", sampleId: "DOC_QA" },
    ];
    const { fitting, other } = splitDatasetsByFit(list, rag);
    expect(fitting.map((d) => d.name)).toEqual(["b", "d"]);
    expect(other.map((d) => d.name)).toEqual(["a", "c"]);
    expect(splitDatasetsByFit(list, null).fitting).toEqual([]);
  });
});

describe("starting metrics", () => {
  it("uses metrics both the scenario and the dataset suggest", () => {
    expect(preselectMetrics(["accuracy", "faithfulness", "latency"], ["faithfulness", "accuracy"])).toEqual([
      "accuracy",
      "faithfulness",
    ]);
  });

  it("falls back to the dataset's suggestions when they share none, or there is no scenario", () => {
    expect(preselectMetrics(["field_accuracy", "json_format"], ["completeness"])).toEqual(["field_accuracy", "json_format"]);
    expect(preselectMetrics(["exact_match"])).toEqual(["exact_match"]);
  });
});

describe("scenario search", () => {
  const scenarios = [
    { id: "A", title: "Document Q&A", category: "RAG", description: "Answer from documents" },
    { id: "B", title: "PII Detection", category: "Security", description: "Find personal data" },
  ] as Parameters<typeof filterScenarios>[0];

  it("matches title, category or description, ignoring case", () => {
    expect(filterScenarios(scenarios, "rag").map((s) => s.id)).toEqual(["A"]);
    expect(filterScenarios(scenarios, "PERSONAL").map((s) => s.id)).toEqual(["B"]);
    expect(filterScenarios(scenarios, "  ")).toHaveLength(2);
  });
});

describe("model prices", () => {
  it("shows router prices as varying instead of a negative number", () => {
    expect(hasKnownPrice({ input1kTokens: -1000, output1kTokens: -1000 })).toBe(false);
    expect(formatPerKPrice({ input1kTokens: -1000, output1kTokens: -1000 })).toBe("Price varies (router)");
    expect(formatPerKPrice({ input1kTokens: 0.0025, output1kTokens: 0.015 })).toBe("$0.0025 / $0.0150 / 1K");
    expect(hasKnownPrice({ input1kTokens: 0, output1kTokens: 0 })).toBe(true);
  });

  it("puts chosen models first, then known prices, then the largest context", () => {
    const row = (modelId: string, input: number, contextWindow: number) => ({
      modelId,
      pricing: { input1kTokens: input, output1kTokens: input },
      contextWindow,
    });
    const rows = [row("router", -1000, 2_000_000), row("big", 0.01, 1_000_000), row("small", 0.001, 100_000), row("chosen", 0.02, 8_000)];
    expect(sortModelRows(rows, "recommended", new Set(["chosen"])).map((r) => r.modelId)).toEqual(["chosen", "big", "small", "router"]);
    expect(sortModelRows(rows, "context").map((r) => r.modelId)).toEqual(["big", "small", "chosen", "router"]);
    expect(sortModelRows(rows, "input-price").map((r) => r.modelId)).toEqual(["small", "big", "chosen", "router"]);
  });
});
