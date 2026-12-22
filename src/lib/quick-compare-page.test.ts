import { describe, expect, it } from "vitest";
import type { ModelRankRow } from "./features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
import {
	availableTabs,
	costComparison,
	costPer1000,
	defaultTab,
	leaderboardRows,
	parseTabHash,
	runStatusBadge,
	voteForKey,
} from "./quick-compare-page";

function row(inferenceId: string, wins: number, losses: number, ties = 0): ModelRankRow {
	return {
		inferenceId,
		displayName: inferenceId.toUpperCase(),
		elo: 1500 + wins * 10,
		wins,
		losses,
		ties,
		bothPoor: 0,
		games: wins + losses + ties,
		starSum: 0,
		starCount: 0,
	} as ModelRankRow;
}

describe("availableTabs", () => {
	const base = { hasResponses: true, successfulCount: 3, canWatch: false, earlierRunCount: 0 };

	it("has Results and Answers for a finished comparison", () => {
		expect(availableTabs(base)).toEqual(["results", "review"]);
	});

	it("adds Watch with a model choice, and History with an earlier run", () => {
		expect(availableTabs({ ...base, canWatch: true, earlierRunCount: 2 })).toEqual(["results", "review", "watch", "history"]);
	});

	it("has no Results with a single answer", () => {
		expect(availableTabs({ ...base, successfulCount: 1 })).toEqual(["review"]);
	});

	it("keeps Watch and History reachable while a rerun has no answers yet", () => {
		expect(availableTabs({ ...base, hasResponses: false, canWatch: true, earlierRunCount: 1 })).toEqual(["watch", "history"]);
		expect(availableTabs({ ...base, hasResponses: false })).toEqual([]);
	});
});

describe("defaultTab", () => {
	const all = ["results", "review", "watch", "history"] as const;

	it("opens the tab named in the URL when it exists", () => {
		expect(defaultTab([...all], { fromHash: "history", allPairsRated: false, hasChoice: false })).toBe("history");
		expect(defaultTab(["review"], { fromHash: "results", allPairsRated: true, hasChoice: true })).toBe("review");
	});

	it("opens Results once nothing is left to review", () => {
		expect(defaultTab([...all], { fromHash: null, allPairsRated: true, hasChoice: false })).toBe("results");
		expect(defaultTab([...all], { fromHash: null, allPairsRated: false, hasChoice: true })).toBe("results");
	});

	it("opens Answers while pairs are left", () => {
		expect(defaultTab([...all], { fromHash: null, allPairsRated: false, hasChoice: false })).toBe("review");
	});

	it("returns null with no tabs", () => {
		expect(defaultTab([], { fromHash: null, allPairsRated: false, hasChoice: false })).toBeNull();
	});
});

describe("costs", () => {
	it("shows a cost for a thousand runs", () => {
		expect(costPer1000(0.000013)).toBe("$0.013");
		expect(costPer1000(0.00098)).toBe("$0.98");
		expect(costPer1000(0.0123)).toBe("$12.30");
		expect(costPer1000(0)).toBe("$0");
	});

	it("compares each cost with the lowest", () => {
		const costs = [0.000013, 0.00098, null];
		expect(costComparison(0.000013, costs)).toBe("Lowest");
		expect(costComparison(0.00098, costs)).toBe("75× the lowest");
		expect(costComparison(null, costs)).toBeNull();
		expect(costComparison(0.1, [0.1, 0.1])).toBeNull();
	});
});

describe("parseTabHash", () => {
	it("reads known tabs and ignores anything else", () => {
		expect(parseTabHash("#results")).toBe("results");
		expect(parseTabHash("review")).toBe("review");
		expect(parseTabHash("#comparison-decision")).toBeNull();
		expect(parseTabHash("")).toBeNull();
	});
});

describe("leaderboardRows", () => {
	it("lists ranked models first with a rank and preference rate, then the rest without", () => {
		const rows = leaderboardRows(
			[row("a", 3, 1), row("b", 0, 0), row("c", 1, 1, 2)],
			[{ inferenceId: "a", latencyMs: 70, observedTestRunCostUsd: 0.002 }, { inferenceId: "c" }],
		);
		expect(rows.map((r) => [r.inferenceId, r.rank])).toEqual([["a", 1], ["c", 2], ["b", null]]);
		expect(rows[0]).toMatchObject({ compared: 4, preferenceRate: 0.75, latencyMs: 70, costUsd: 0.002 });
		expect(rows[1]).toMatchObject({ compared: 4, preferenceRate: 0.25, ties: 2, latencyMs: null, costUsd: null });
		expect(rows[2]).toMatchObject({ compared: 0, preferenceRate: null });
	});
});

describe("runStatusBadge", () => {
	it("maps run states to a label and tone", () => {
		expect(runStatusBadge("completed")).toEqual({ label: "Completed", tone: "success" });
		expect(runStatusBadge("running").tone).toBe("info");
		expect(runStatusBadge("failed").tone).toBe("danger");
		expect(runStatusBadge("paused")).toEqual({ label: "Paused", tone: "neutral" });
	});
});

describe("voteForKey", () => {
	it("maps A, B, T and P to votes in either case", () => {
		expect(voteForKey({ key: "a" })).toBe("left");
		expect(voteForKey({ key: "B" })).toBe("right");
		expect(voteForKey({ key: "t" })).toBe("tie");
		expect(voteForKey({ key: "p" })).toBe("both_poor");
	});

	it("ignores other keys, modifiers and typing in a field", () => {
		expect(voteForKey({ key: "x" })).toBeNull();
		expect(voteForKey({ key: "a", metaKey: true })).toBeNull();
		expect(voteForKey({ key: "a", ctrlKey: true })).toBeNull();
		expect(voteForKey({ key: "a", inField: true })).toBeNull();
	});
});
