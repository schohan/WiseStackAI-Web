import { describe, expect, it } from "vitest";
import { readLimits, runBlocker } from "./run-settings";

describe("readLimits", () => {
	it("reads numbers above 0, and takes empty as no limit", () => {
		expect(readLimits(" 1200 ", "")).toEqual({ maxAvgLatencyMs: 1200, perRequestUsd: null, problems: { latency: null, perRequest: null } });
		expect(readLimits("fast", "0").problems).toEqual({ latency: expect.stringContaining("milliseconds"), perRequest: expect.stringContaining("dollars") });
	});
});

describe("runBlocker", () => {
	const clear = {
		facts: { cases: 2, problem: null, blockedMetrics: {}, slots: {}, withImages: 0 },
		metrics: ["accuracy"], modelsWithoutImages: 0, judgeMissing: false, promptProblem: null,
		limitProblems: { latency: null, perRequest: null }, controlProblems: {},
	};

	it("is null when the run can start", () => expect(runBlocker(clear)).toBeNull());

	it("names the first problem and the field that fixes it", () => {
		expect(runBlocker({ ...clear, metrics: [], judgeMissing: true })?.target).toBe("run-scores");
		expect(runBlocker({ ...clear, facts: { ...clear.facts, blockedMetrics: { accuracy: "No expected answers." } } }))
			.toEqual({ message: "Reference overlap: No expected answers.", target: "run-scores" });
		expect(runBlocker({ ...clear, judgeMissing: true })?.target).toBe("run-judge");
		expect(runBlocker({ ...clear, promptProblem: "x" })?.target).toBe("run-prompt");
		expect(runBlocker({ ...clear, controlProblems: { seed: "Enter a whole number." } })).toEqual({ message: "Enter a whole number.", target: "run-seed" });
	});
});
