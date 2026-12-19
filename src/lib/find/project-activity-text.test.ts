import { describe, expect, it } from "vitest";
import { activitySummary, contentsSummary } from "./project-activity-text";

describe("project activity in words", () => {
	it("lists only what is there", () => {
		expect(activitySummary({ answerChecks: 3, newModelWatches: 1, approvedWatches: 1, activeRuns: [] }))
			.toBe("3 answer checks, 1 new model watch and 1 approved model watch");
		expect(activitySummary({ answerChecks: 0, newModelWatches: 0, approvedWatches: 0, activeRuns: [] })).toBe("");
		expect(contentsSummary({ comparisons: 1, benchmarks: 0, datasets: 2, prompts: 0 })).toBe("1 comparison and 2 datasets");
	});
});
