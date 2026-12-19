import { describe, expect, it } from "vitest";
import { inferSuggestedMetrics, metricsForDispatch } from "./dataset-metrics";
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

	it("suggests output metrics for the meeting action extraction sample", async () => {
		const sampleId = "MEETING_ACTION_ITEMS";
		const rows = await loadSampleRows(sampleId);
		expect(inferSuggestedMetrics({ isSample: true, sampleId }, rows)).toEqual([
			"accuracy", "completeness", "formatCompliance",
		]);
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

	it("judges research and custom datasets on their criteria, plus the reference when cases have one", () => {
		const open = [{ input: "Compare vendors", tags: [] }] as unknown as Parameters<typeof inferSuggestedMetrics>[1];
		const referenced = [{ input: "Compare vendors", reference: "Vendor A", tags: [] }] as unknown as Parameters<typeof inferSuggestedMetrics>[1];
		expect(inferSuggestedMetrics({ taskType: "research" }, open)).toEqual(["rubric_score"]);
		expect(inferSuggestedMetrics({ taskType: "research" }, referenced)).toEqual(["rubric_score", "factual_correctness"]);
		expect(inferSuggestedMetrics({ taskType: "custom" })).toEqual(["rubric_score"]);
	});

	it("judges answers that can be worded many ways, and compares labels as text", () => {
		const row = { id: "1", kind: "text_generation", input: "Ask", expected: { type: "equals", value: "Yes" }, environment: {}, metadata: {}, tags: [] };
		const rows = [row] as unknown as Parameters<typeof inferSuggestedMetrics>[1];
		const blank = [{ ...row, expected: { type: "contains", value: [] } }] as unknown as Parameters<typeof inferSuggestedMetrics>[1];
		expect(inferSuggestedMetrics({ taskType: "question_answering" }, rows)).toEqual(["factual_correctness"]);
		expect(inferSuggestedMetrics({ taskType: "summarization" }, rows)).toEqual(["factual_correctness"]);
		expect(inferSuggestedMetrics({ taskType: "classification" }, rows)).toEqual(["accuracy", "completeness"]);
		expect(inferSuggestedMetrics({}, rows)).toEqual(["accuracy", "completeness"]);
		expect(inferSuggestedMetrics({ taskType: "question_answering" }, blank)).toEqual(["accuracy", "completeness"]);
	});

	it("returns empty array for custom uploads without criteria", () => {
		expect(inferSuggestedMetrics({ isSample: false })).toEqual([]);
		expect(inferSuggestedMetrics({ isSample: false }, [])).toEqual([]);
	});
});

describe("metricsForDispatch", () => {
	it("drops tool metrics from a saved meeting action benchmark with output metrics", async () => {
		const rows = await loadSampleRows("MEETING_ACTION_ITEMS");
		expect(metricsForDispatch(["accuracy", "completeness", "task_success_rate", "formatCompliance"], rows))
			.toEqual(["accuracy", "completeness", "formatCompliance"]);
	});

	it("preserves tool metrics for agent datasets and leaves a tool-only configuration for validation", async () => {
		const metrics = ["tool_accuracy", "task_success_rate"];
		const meetingRows = await loadSampleRows("MEETING_ACTION_ITEMS");
		const agentRows = await loadSampleRows("TOOL_USE_AGENT");
		expect(agentRows.every((row) => row.kind === "agent")).toBe(true);
		expect(metricsForDispatch([...metrics, "latency"], agentRows)).toEqual([...metrics, "latency"]);
		expect(metricsForDispatch(metrics, meetingRows)).toEqual(metrics);
	});
});
