import { describe, expect, it } from "vitest";
import type { ModelRankRow } from "./features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
import {
	availableTabs,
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
	const base = { hasResponses: true, successfulCount: 3, namesShown: true, earlierRunCount: 0 };

	it("has Review and Results for a finished comparison", () => {
		expect(availableTabs(base)).toEqual(["review", "results"]);
	});

	it("adds History only when there is an earlier run", () => {
		expect(availableTabs({ ...base, earlierRunCount: 2 })).toEqual(["review", "results", "history"]);
	});

	it("hides Results and History during blind review, since they name the models", () => {
		expect(availableTabs({ ...base, namesShown: false, earlierRunCount: 1 })).toEqual(["review"]);
	});

	it("has no Results with a single answer", () => {
		expect(availableTabs({ ...base, successfulCount: 1 })).toEqual(["review"]);
	});

	it("keeps History reachable while a rerun has no answers yet", () => {
		expect(availableTabs({ ...base, hasResponses: false, earlierRunCount: 1 })).toEqual(["history"]);
		expect(availableTabs({ ...base, hasResponses: false })).toEqual([]);
	});
});

describe("defaultTab", () => {
	const all = ["review", "results", "history"] as const;

	it("opens the tab named in the URL when it exists", () => {
		expect(defaultTab([...all], { fromHash: "history", allPairsRated: false, hasChoice: false })).toBe("history");
		expect(defaultTab(["review"], { fromHash: "results", allPairsRated: true, hasChoice: true })).toBe("review");
	});

	it("opens Results once nothing is left to review", () => {
		expect(defaultTab([...all], { fromHash: null, allPairsRated: true, hasChoice: false })).toBe("results");
		expect(defaultTab([...all], { fromHash: null, allPairsRated: false, hasChoice: true })).toBe("results");
	});

	it("opens Review while pairs are left", () => {
		expect(defaultTab([...all], { fromHash: null, allPairsRated: false, hasChoice: false })).toBe("review");
	});

	it("returns null with no tabs", () => {
		expect(defaultTab([], { fromHash: null, allPairsRated: false, hasChoice: false })).toBeNull();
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
