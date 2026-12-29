import { describe, expect, it } from "vitest";
import { checkMustHaves, estimatedRequestUsd, hasMustHaves, meetsMustHaves, mustHavesOf, mustHavesText, readMustHaves } from "./must-haves";

const limits = { maxAvgLatencyMs: 2000, perRequestUsd: 0.01 };

describe("must-haves", () => {
	it("says the limits in words, or nothing when there are none", () => {
		expect(mustHavesText(limits)).toBe("at most 2.0 s on average and $0.01 a request ($10.00 per 1,000)");
		expect(mustHavesText({ maxAvgLatencyMs: null, perRequestUsd: 0.0005 })).toBe("at most $0.0005 a request ($0.5 per 1,000)");
		expect(mustHavesText({ maxAvgLatencyMs: null, perRequestUsd: null })).toBeNull();
		expect(hasMustHaves(undefined)).toBe(false);
	});

	it("reads a request body, and refuses what isn't a number above 0", () => {
		expect(readMustHaves({ maxAvgLatencyMs: 800 })).toEqual({ maxAvgLatencyMs: 800, perRequestUsd: null });
		expect(readMustHaves({})).toEqual({ maxAvgLatencyMs: null, perRequestUsd: null });
		for (const bad of [null, [], { perRequestUsd: 0 }, { perRequestUsd: "1" }, { maxAvgLatencyMs: -5 }]) expect(readMustHaves(bad)).toBeNull();
	});

	it("reads a dataset test's limits", () => {
		expect(mustHavesOf({ maxAvgLatencyMs: 900, maxBudget: { perRequestUsd: 0.02 } })).toEqual({ maxAvgLatencyMs: 900, perRequestUsd: 0.02 });
		expect(mustHavesOf(undefined)).toEqual({ maxAvgLatencyMs: null, perRequestUsd: null });
	});

	it("meets a limit it is exactly on, and never one that wasn't measured", () => {
		expect(meetsMustHaves(limits, { latencyMs: 2000, costUsd: 0.01 })).toBe(true);
		expect(meetsMustHaves(limits, { latencyMs: 2001, costUsd: 0.01 })).toBe(false);
		expect(checkMustHaves(limits, { latencyMs: 3200, costUsd: null }).map((check) => [check.state, check.text])).toEqual([
			["over", "3.2 s on average, limit 2.0 s"],
			["unknown", "Cost not measured, limit $0.01"],
		]);
		expect(meetsMustHaves(null, { latencyMs: null, costUsd: null })).toBe(true);
	});

	it("estimates a request at list price, except for a router", () => {
		const tokens = { inputTokensPerRequest: 1000, outputTokensPerRequest: 500 };
		expect(estimatedRequestUsd({ input1kTokens: 0.002, output1kTokens: 0.01 }, tokens)).toBeCloseTo(0.007);
		expect(estimatedRequestUsd({ input1kTokens: -1, output1kTokens: -1 }, tokens)).toBeNull();
		expect(estimatedRequestUsd(undefined, tokens)).toBeNull();
	});
});
