import { describe, expect, it } from "vitest";
import { inferSuggestedMetrics } from "./dataset-metrics";
import { getCatalogEntry } from "./sample-catalog";

describe("inferSuggestedMetrics", () => {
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
