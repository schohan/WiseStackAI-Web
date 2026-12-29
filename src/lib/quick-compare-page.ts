/**
 * Decisions behind the comparison page's layout: which tabs it has, which opens first,
 * how the leaderboard reads, and which keys vote. Kept out of the components so they can be tested.
 */
import type { DatasetScore } from "./comparison-dataset-test";
import { csvCell } from "./csv";
import { sortRows, type SortDirection, type TableSort } from "./table-sort";
import type { ModelRankRow } from "./features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";

export type ComparisonTab = "results" | "review" | "dataset" | "watch" | "history";

export const COMPARISON_TABS: readonly ComparisonTab[] = ["results", "review", "dataset", "watch", "history"];

export const COMPARISON_TAB_LABELS: Record<ComparisonTab, string> = {
	results: "Results",
	review: "Answers",
	dataset: "Dataset test",
	watch: "Watch",
	history: "History",
};

export interface TabContext {
	/** The current run finished with at least one answer. */
	hasResponses: boolean;
	/** Answers that can be ranked against each other. */
	successfulCount: number;
	/** Dataset tests are on for the organization. */
	datasetTests: boolean;
	/** A named model choice exists, and the viewer may see its watches. */
	canWatch: boolean;
	earlierRunCount: number;
}

/**
 * Results needs two answers to rank; Answers and Dataset test need one; Watch needs a model choice; History needs an
 * earlier run. Blind review doesn't change the tabs, so the page doesn't move: the ones that name
 * models are covered instead.
 */
export function availableTabs(context: TabContext): ComparisonTab[] {
	const tabs: ComparisonTab[] = [];
	if (context.hasResponses && context.successfulCount > 1) tabs.push("results");
	if (context.hasResponses) tabs.push("review");
	if (context.hasResponses && context.datasetTests) tabs.push("dataset");
	if (context.canWatch) tabs.push("watch");
	if (context.earlierRunCount > 0) tabs.push("history");
	return tabs;
}

export function parseTabHash(hash: string): ComparisonTab | null {
	const value = hash.replace(/^#/, "");
	return (COMPARISON_TABS as readonly string[]).includes(value) ? (value as ComparisonTab) : null;
}

/**
 * The tab that opens first: the one in the URL if it exists, else Results once there is
 * nothing left to review (every pair rated, or a model already chosen), else Answers.
 */
export function defaultTab(
	available: ComparisonTab[],
	state: { fromHash: ComparisonTab | null; allPairsRated: boolean; hasChoice: boolean },
): ComparisonTab | null {
	if (state.fromHash && available.includes(state.fromHash)) return state.fromHash;
	if (available.includes("results") && (state.allPairsRated || state.hasChoice)) return "results";
	return available.includes("review") ? "review" : (available[0] ?? null);
}

export interface LeaderboardRow {
	inferenceId: string;
	displayName: string;
	/** 1-based among compared models; null when the model has not been compared yet. */
	rank: number | null;
	wins: number;
	ties: number;
	/** Comparisons that counted (wins, losses and ties). */
	compared: number;
	/** Share of counted comparisons won, 0 to 1; null before any. */
	preferenceRate: number | null;
	elo: number;
	latencyMs: number | null;
	costUsd: number | null;
	/** From the comparison's dataset tests; absent until this model was tested. */
	dataset?: DatasetScore;
}

interface OutputFacts {
	inferenceId: string;
	latencyMs?: number;
	observedTestRunCostUsd?: number;
}

/** Ranked models in rank order, then the ones not compared yet in their original order. */
export function leaderboardRows(rankRows: ModelRankRow[], outputs: OutputFacts[]): LeaderboardRow[] {
	const facts = new Map(outputs.map((output) => [output.inferenceId, output]));
	const ranked = rankRows.filter((row) => row.games > 0);
	const unranked = rankRows.filter((row) => row.games === 0);
	return [...ranked, ...unranked].map((row, index) => {
		const compared = row.wins + row.losses + row.ties;
		const output = facts.get(row.inferenceId);
		return {
			inferenceId: row.inferenceId,
			displayName: row.displayName,
			rank: row.games > 0 ? index + 1 : null,
			wins: row.wins,
			ties: row.ties,
			compared,
			preferenceRate: compared > 0 ? row.wins / compared : null,
			elo: row.elo,
			latencyMs: output?.latencyMs ?? null,
			costUsd: output?.observedTestRunCostUsd ?? null,
		};
	});
}

export type ResultsView = "cards" | "table";

const RESULTS_VIEW_KEY = "ws-comparison-results-view";

/** The viewer's last pick on this browser, else the table. */
export function readResultsView(): ResultsView {
	try {
		const saved = localStorage.getItem(RESULTS_VIEW_KEY);
		return saved === "cards" ? "cards" : "table";
	} catch {
		return "table";
	}
}

export function saveResultsView(view: ResultsView): void {
	try {
		localStorage.setItem(RESULTS_VIEW_KEY, view);
	} catch {
		/* private browsing */
	}
}

export type ResultColumn = "model" | "preferred" | "dataset" | "score" | "latency" | "cost";

/** Which way is best first, and how a phone's "Sort by" list names the column. */
export const RESULT_COLUMNS: Record<ResultColumn, { first: SortDirection; sortLabel: string }> = {
	model: { first: "asc", sortLabel: "Model name" },
	preferred: { first: "desc", sortLabel: "Most preferred" },
	dataset: { first: "desc", sortLabel: "Highest dataset score" },
	score: { first: "desc", sortLabel: "Highest vote score" },
	latency: { first: "asc", sortLabel: "Fastest" },
	cost: { first: "asc", sortLabel: "Lowest cost" },
};

function resultValue(row: LeaderboardRow, column: string): number | string | null {
	if (column === "model") return row.displayName;
	if (column === "preferred") return row.preferenceRate;
	if (column === "dataset") return row.dataset?.value ?? null;
	if (column === "score") return row.compared > 0 ? row.elo : null;
	if (column === "latency") return row.latencyMs;
	return row.costUsd;
}

/** The ranking in another order. Ranks stay with their models, and models without a value come last. */
export function sortResults(rows: LeaderboardRow[], sort: TableSort | null): LeaderboardRow[] {
	return sort ? sortRows(rows, (row) => resultValue(row, sort.key), sort.direction) : rows;
}

/** The ranking as a CSV file, in ranking order, then the models that gave no answer. */
export function resultsCsv(rows: readonly LeaderboardRow[], unanswered: readonly { inferenceId: string; displayName: string; reason: string }[]): string {
	const header = ["Rank", "Model", "Model ID", "Votes won", "Votes tied", "Votes counted", "Preferred %", "Vote score", "Dataset score", "Dataset cases", "Latency (ms)", "Cost per 1,000 runs (USD)", "Didn't answer"];
	const lines = [
		header,
		...rows.map((row) => [
			row.rank, row.displayName, row.inferenceId, row.wins, row.ties, row.compared,
			row.preferenceRate === null ? null : Math.round(row.preferenceRate * 100),
			row.compared > 0 ? Math.round(row.elo) : null,
			row.dataset?.text ?? null, row.dataset?.cases ?? null,
			row.latencyMs === null ? null : Math.round(row.latencyMs),
			row.costUsd === null ? null : Number((row.costUsd * 1000).toPrecision(6)),
			null,
		]),
		...unanswered.map((model) => [null, model.displayName, model.inferenceId, null, null, null, null, null, null, null, null, null, model.reason]),
	];
	return `${lines.map((cells) => cells.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

/** Fewer votes than this put a model ahead, but don't make it the leader. */
export const LEADER_MIN_VOTES = 3;

/** One answer's cost, for a thousand like it: costs this small can't be compared by eye. */
export function costPer1000(costUsd: number): string {
	const value = costUsd * 1000;
	if (value === 0) return "$0";
	if (value >= 1) return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
	return `$${value.toLocaleString("en-US", { maximumSignificantDigits: 2 })}`;
}

/** How a cost compares with the lowest: "Lowest", "75× the lowest", or null when nothing differs. */
export function costComparison(costUsd: number | null, all: readonly (number | null)[]): string | null {
	const known = all.filter((cost): cost is number => cost !== null && cost > 0);
	if (costUsd === null || costUsd <= 0 || known.length < 2) return null;
	const lowest = Math.min(...known);
	if (Math.max(...known) === lowest) return null;
	const ratio = costUsd / lowest;
	if (ratio === 1) return "Lowest";
	return `${ratio >= 10 ? Math.round(ratio).toLocaleString("en-US") : ratio.toFixed(1)}× the lowest`;
}

export type BadgeTone = "success" | "info" | "warning" | "danger" | "neutral";

export function runStatusBadge(status: string): { label: string; tone: BadgeTone } {
	switch (status) {
		case "completed":
			return { label: "Completed", tone: "success" };
		case "running":
			return { label: "Running", tone: "info" };
		case "queued":
			return { label: "Queued", tone: "info" };
		case "failed":
			return { label: "Failed", tone: "danger" };
		case "cancelled":
			return { label: "Cancelled", tone: "neutral" };
		default:
			return { label: status.charAt(0).toUpperCase() + status.slice(1), tone: "neutral" };
	}
}

export type VotePreference = "left" | "right" | "tie" | "both_poor";

export interface VoteKeyEvent {
	key: string;
	ctrlKey?: boolean;
	metaKey?: boolean;
	altKey?: boolean;
	/** The key was pressed while typing in a field, so it is text, not a shortcut. */
	inField?: boolean;
}

const VOTE_KEYS: Record<string, VotePreference> = { a: "left", b: "right", t: "tie", p: "both_poor" };

/** A, B, T and P vote; anything typed into a field or held with a modifier is ignored. */
export function voteForKey(event: VoteKeyEvent): VotePreference | null {
	if (event.inField || event.ctrlKey || event.metaKey || event.altKey) return null;
	return VOTE_KEYS[event.key.toLowerCase()] ?? null;
}

/** True when the key goes to text entry rather than the page. */
export function isTypingTarget(target: EventTarget | null): boolean {
	if (!target || typeof (target as Element).closest !== "function") return false;
	return Boolean((target as Element).closest("input, textarea, select, [contenteditable=''], [contenteditable='true']"));
}
