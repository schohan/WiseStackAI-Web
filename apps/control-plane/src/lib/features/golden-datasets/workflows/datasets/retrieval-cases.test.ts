import { describe, expect, it } from "vitest";
import { GoldenDatasetService } from "./golden-dataset.service";
import { profileSamples } from "./dataset-profile";
import { metricsForDispatch, metricPackForFamily } from "./dataset-metrics";
import { loadSampleRows } from "./sample-catalog";
import { datasetFitsScenario } from "../../../../find/scenario-fit";
import { AVAILABLE_METRICS } from "../../../benchmarks/workflows/runs/benchmark.schema";
import { assignModelRanks } from "../../../benchmarks/workflows/runs/model-ranking";

const retrievalCase = (changes: Record<string, unknown> = {}) => ({
  id: "q-01",
  kind: "retrieval",
  input: { query: "How long do refunds take?" },
  context: {
    corpus: [
      { id: "refunds", text: "Refunds arrive within 5 to 10 business days." },
      { id: "sso", text: "Single sign-on is on the Business plan." },
    ],
  },
  expected: { type: "equals", value: { relevant_ids: ["refunds"] } },
  environment: {},
  metadata: {},
  tags: ["retrieval"],
  ...changes,
});

describe("retrieval (embedding) cases", () => {
  it("imports a query, its candidate corpus and the relevant ids", () => {
    const [sample] = GoldenDatasetService.parseSamples([retrievalCase()], "json");
    expect(sample.kind).toBe("retrieval");
    expect(profileSamples([sample]).family).toBe("retrieval");
  });

  it("rejects cases the runner couldn't score, on import", () => {
    const parse = (changes: Record<string, unknown>) => () => GoldenDatasetService.parseSamples([retrievalCase(changes)], "json");
    expect(parse({ input: "refunds?" })).toThrow(/input\.query/);
    expect(parse({ context: { corpus: [] } })).toThrow(/context\.corpus/);
    expect(parse({ context: { corpus: [{ id: "a" }] } })).toThrow(/"id" and "text"/);
    expect(parse({ context: { corpus: [{ id: "a", text: "x" }, { id: "a", text: "y" }] } })).toThrow(/repeated/);
    expect(parse({ expected: { type: "equals", value: { relevant_ids: ["missing"] } } })).toThrow(/relevant_ids/);
  });

  it("suggests and sends the three ranking metrics, which the run accepts", () => {
    const pack = metricPackForFamily("retrieval");
    expect(pack).toEqual(["recall_at_5", "mrr", "ndcg_at_5"]);
    for (const metric of pack) expect(AVAILABLE_METRICS).toContain(metric);
    const samples = GoldenDatasetService.parseSamples([retrievalCase()], "json");
    expect(metricsForDispatch(pack, samples)).toEqual(pack);
  });

  it("ships a valid 12-case sample for the Embeddings & Semantic Search scenario", async () => {
    const rows = await loadSampleRows("EMBEDDINGS_SEARCH");
    expect(rows).toHaveLength(12);
    expect(GoldenDatasetService.parseSamples(rows, "json")).toHaveLength(12);
    expect(profileSamples(rows).family).toBe("retrieval");
  });

  it("fits retrieval datasets to the Embeddings scenario and ranks models on nDCG", () => {
    expect(datasetFitsScenario({ taskType: "retrieval" }, { id: "EMBEDDINGS_SEARCH", category: "Embeddings" })).toBe(true);
    const ranks = assignModelRanks([
      { modelId: "a", scores: { recall_at_5: 1, mrr: 0.5, ndcg_at_5: 0.6 }, cost: 0, latencyMs: 0 },
      { modelId: "b", scores: { recall_at_5: 1, mrr: 0.4, ndcg_at_5: 0.9 }, cost: 0, latencyMs: 0 },
    ]);
    expect(ranks.map((rank) => rank.modelId)).toEqual(["b", "a"]);
  });
});
