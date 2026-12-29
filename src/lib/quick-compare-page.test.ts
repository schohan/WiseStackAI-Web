import { describe, expect, it, vi } from "vitest";
import type { ModelRankRow } from "./features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";
import {
	availableTabs,
	costComparison,
	costPer1000,
	defaultTab,
	leaderboardRows,
	parseTabHash,
	resultsCsv,
	readResultsView,
	saveResultsView,
	runStatusBadge,
	sortResults,
	voteForKey,
	type LeaderboardRow,
} from "./quick-compare-page";
import { csvRows } from "./csv";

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
	const base = { hasResponses: true, successfulCount: 3, datasetTests: false, canWatch: false, earlierRunCount: 0 };

	it("has Results and Answers for a finished comparison", () => {
		expect(availableTabs(base)).toEqual(["results", "review"]);
	});

	it("adds Watch with a model choice, and History with an earlier run", () => {
		expect(availableTabs({ ...base, canWatch: true, earlierRunCount: 2 })).toEqual(["results", "review", "watch", "history"]);
	});

	it("adds Dataset test where benchmarks are on and there is an answer to test", () => {
		expect(availableTabs({ ...base, datasetTests: true })).toEqual(["results", "review", "dataset"]);
		expect(availableTabs({ ...base, datasetTests: true, hasResponses: false })).toEqual([]);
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

describe("results table", () => {
	const row = (name: string, facts: Partial<LeaderboardRow>): LeaderboardRow => ({
		inferenceId: `lab/${name.toLowerCase()}`, displayName: name, rank: null, wins: 0, ties: 0, compared: 0,
		preferenceRate: null, elo: 1500, latencyMs: null, costUsd: null, ...facts,
	});
	const rows = [
		row("Beta", { rank: 1, wins: 2, compared: 2, preferenceRate: 1, elo: 1530, latencyMs: 900, costUsd: 0.004 }),
		row("Alpha", { rank: 2, wins: 0, compared: 2, preferenceRate: 0, elo: 1470, latencyMs: 300, costUsd: 0.001 }),
		row("Gamma", {}),
	];
	const names = (list: LeaderboardRow[]) => list.map((item) => item.displayName);

	it("sorts by any column, keeps each model's rank, and leaves models without a value last", () => {
		expect(names(sortResults(rows, null))).toEqual(["Beta", "Alpha", "Gamma"]);
		expect(names(sortResults(rows, { key: "model", direction: "asc" }))).toEqual(["Alpha", "Beta", "Gamma"]);
		expect(names(sortResults(rows, { key: "latency", direction: "asc" }))).toEqual(["Alpha", "Beta", "Gamma"]);
		expect(names(sortResults(rows, { key: "cost", direction: "desc" }))).toEqual(["Beta", "Alpha", "Gamma"]);
		expect(names(sortResults(rows, { key: "score", direction: "asc" }))).toEqual(["Alpha", "Beta", "Gamma"]);
		expect(sortResults(rows, { key: "latency", direction: "asc" }).map((item) => item.rank)).toEqual([2, 1, null]);
	});

	it("opens as a table until the viewer picks cards", () => {
		const saved = new Map<string, string>();
		vi.stubGlobal("localStorage", { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value) });
		expect(readResultsView()).toBe("table");
		saveResultsView("cards");
		expect(readResultsView()).toBe("cards");
		vi.unstubAllGlobals();
	});

	it("exports the ranking and the models that didn't answer, without formulas", () => {
		const lines = csvRows(resultsCsv(rows, [{ inferenceId: "lab/delta", displayName: "=Delta", reason: 'Error, "timeout"' }]));
		expect(lines).toHaveLength(5);
		expect(lines[1]).toEqual(["1", "Beta", "lab/beta", "2", "0", "2", "100", "1530", "", "", "900", "4", ""]);
		expect(lines[3]?.slice(0, 3)).toEqual(["", "Gamma", "lab/gamma"]);
		expect(lines[4]?.[1]).toBe("'=Delta");
		expect(lines[4]?.[12]).toBe('Error, "timeout"');
	});
});
