import { describe, expect, it } from "vitest";
import { metricChoices, scoresForDataset } from "./dataset-scores";

const fields = ["field_accuracy", "formatCompliance"];
const offered = metricChoices(fields, ["structured_output"], false);

describe("scores when the dataset changes", () => {
	it("starts with what the dataset suggests", () => {
		expect(scoresForDataset({ selected: [], previousStart: null, suggested: fields, choices: offered })).toEqual({ metrics: fields, start: fields, dropped: [] });
	});

	it("replaces the scores the previous dataset started with, without reporting them", () => {
		const result = scoresForDataset({ selected: ["factual_correctness"], previousStart: ["factual_correctness"], suggested: fields, choices: offered });
		expect(result.metrics).toEqual(fields);
		expect(result.dropped).toEqual([]);
	});

	it("keeps a score added by hand only when the new dataset offers it", () => {
		const base = { previousStart: ["accuracy"], suggested: fields, choices: [...fields, "latency_ok"] };
		expect(scoresForDataset({ ...base, selected: ["accuracy", "latency_ok"] }).metrics).toEqual([...fields, "latency_ok"]);
		expect(scoresForDataset({ ...base, selected: ["accuracy", "recall_at_5"] }).dropped).toEqual(["recall_at_5"]);
	});

	it("leaves the scores as they were when both datasets suggest the same", () => {
		const same = { previousStart: fields, suggested: fields, choices: offered };
		expect(scoresForDataset({ ...same, selected: ["field_accuracy"] })).toMatchObject({ metrics: ["field_accuracy"], dropped: [] });
	});

	it("keeps only suggested scores when it isn't known what the last dataset started with", () => {
		const result = scoresForDataset({ selected: ["accuracy", "field_accuracy"], previousStart: null, suggested: fields, choices: ["accuracy", ...offered] });
		expect(result).toMatchObject({ metrics: fields, dropped: ["accuracy"] });
	});
});

describe("metricChoices", () => {
	it("offers routing and retriever scores only where they work", () => {
		expect(metricChoices(["accuracy"], ["text_generation"], false)).not.toContain("routing_queue_match");
		expect(metricChoices(["routing_queue_match"], ["structured_output"], false)).toContain("routing_queue_match");
		expect(metricChoices([], [], false)).not.toContain("contextual_recall");
		expect(metricChoices([], [], true)).toContain("contextual_recall");
	});
});
