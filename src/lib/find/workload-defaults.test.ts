import { describe, expect, it } from "vitest";
import { requestsPerMonth, startingNumberCount, STARTING_SOURCES, workloadSources } from "./workload-defaults";

describe("workload number sources", () => {
	const starting = { requestsPerMonth: 10_000, inputTokensPerRequest: 1_000, outputTokensPerRequest: 250 };

	it("works out the sources of a plan saved before they were recorded", () => {
		expect(workloadSources(starting)).toEqual(STARTING_SOURCES);
		expect(workloadSources({ ...starting, requestsPerMonth: 500 })).toEqual({ ...STARTING_SOURCES, requests: "estimate" });
	});

	it("keeps saved sources, so a confirmed 10,000 stays an estimate", () => {
		const saved = { requests: "estimate", inputTokens: "measured", outputTokens: "default" } as const;
		expect(workloadSources(starting, saved)).toEqual(saved);
		expect(startingNumberCount(saved)).toBe(1);
	});

	it("turns a daily volume into a monthly one", () => {
		expect(requestsPerMonth({ requestsPerPeriod: 100, requestPeriod: "day", daysPerMonth: 20 })).toBe(2_000);
		expect(requestsPerMonth({ requestsPerPeriod: 100, requestPeriod: "month", daysPerMonth: 20 })).toBe(100);
	});
});
