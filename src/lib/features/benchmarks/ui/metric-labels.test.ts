import { describe, expect, it } from "vitest";
import { benchmarkMetricDescription, benchmarkMetricLabel } from "./metric-labels";

describe("benchmark metric labels", () => {
	it("uses the catalogue's names", () => {
		expect(benchmarkMetricLabel("accuracy")).toBe("Reference overlap");
		expect(benchmarkMetricLabel("answer_relevancy")).toBe("Answer relevancy");
		expect(benchmarkMetricDescription("accuracy")).toMatch(/token coverage/i);
	});

	it("names fields, routing and unknown metrics readably", () => {
		expect(benchmarkMetricLabel("field:invoice_total")).toBe("Field: invoice_total");
		expect(benchmarkMetricLabel("routing_valid_output")).toBe("Invalid output");
		expect(benchmarkMetricLabel("some_new_metric")).toBe("Some new metric");
		expect(benchmarkMetricLabel("someNewMetric")).toBe("Some New Metric");
		expect(benchmarkMetricDescription("some_new_metric")).toBe("");
	});
});
