import { describe, expect, it } from "vitest";
import { inferSuggestedMetrics } from "./dataset-metrics";
import { getCatalogEntry } from "./sample-catalog";

describe("inferSuggestedMetrics", () => {
	it("returns catalog and scenario metrics for sample datasets", () => {
		const metrics = inferSuggestedMetrics({ isSample: true, sampleId: "DOC_QA" });
		const entry = getCatalogEntry("DOC_QA");

		expect(entry).not.toBeNull();
		expect(metrics.length).toBeGreaterThan(0);
		expect(metrics).toContain("accuracy");
		expect(metrics).toContain("relevance");
		expect(metrics).toContain("latency");
	});

	it("returns row-level criteria for custom datasets with evaluationCriteria", () => {
		const metrics = inferSuggestedMetrics(
			{ isSample: false },
			[
				{ evaluationCriteria: ["accuracy", "latency"] },
				{ evaluationCriteria: ["formatCompliance"] },
			] as Parameters<typeof inferSuggestedMetrics>[1],
		);

		expect(metrics).toContain("accuracy");
		expect(metrics).toContain("latency");
		expect(metrics).toContain("formatCompliance");
	});

	it("returns empty array for custom uploads without criteria", () => {
		expect(inferSuggestedMetrics({ isSample: false })).toEqual([]);
		expect(inferSuggestedMetrics({ isSample: false }, [])).toEqual([]);
	});
});
