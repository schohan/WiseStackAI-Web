import { describe, expect, it } from "vitest";
import { inferSuggestedMetrics } from "./dataset-metrics";
import { getCatalogEntry, loadSampleRows } from "./sample-catalog";

describe("inferSuggestedMetrics", () => {
	it("suggests exact routing checks only when all rows have a routing reference", async () => {
		const rows = await loadSampleRows("TOPIC_CLASSIFICATION");
		expect(inferSuggestedMetrics({}, rows)).toEqual([
			"routing_queue_match", "routing_ticket_pass", "routing_topic_match", "routing_valid_output",
		]);
		const other = { ...rows[0], expected: { type: "equals" as const, value: { answer: "billing" } } };
		expect(inferSuggestedMetrics({}, [...rows, other])).not.toContain("routing_queue_match");
	});
	it("returns catalog and scenario metrics for sample datasets", () => {
		const metrics = inferSuggestedMetrics({ isSample: true, sampleId: "DOC_QA" });
		const entry = getCatalogEntry("DOC_QA");

		expect(entry).not.toBeNull();
		expect(metrics).toContain("faithfulness");
		expect(metrics).toContain("factual_correctness");
		expect(metrics).not.toContain("accuracy");
	});

	it("returns row-level tags for custom datasets", () => {
		const metrics = inferSuggestedMetrics(
			{ isSample: false },
			[
				{ tags: ["accuracy", "relevance"] },
				{ tags: ["formatCompliance"] },
			] as Parameters<typeof inferSuggestedMetrics>[1],
		);

		expect(metrics).toContain("accuracy");
		expect(metrics).toContain("formatCompliance");
	});

	it("returns empty array for custom uploads without criteria", () => {
		expect(inferSuggestedMetrics({ isSample: false })).toEqual([]);
		expect(inferSuggestedMetrics({ isSample: false }, [])).toEqual([]);
	});
});
