/**
 * Decisions behind the comparison page's layout: which tabs it has, which opens first,
 * how the leaderboard reads, and which keys vote. Kept out of the components so they can be tested.
 */
import type { ModelRankRow } from "./features/quick-compare/workflows/quick-compare/quick-compare-preference-ranking";

export type ComparisonTab = "review" | "results" | "history";

export const COMPARISON_TABS: readonly ComparisonTab[] = ["review", "results", "history"];

export const COMPARISON_TAB_LABELS: Record<ComparisonTab, string> = {
	review: "Review",
	results: "Results",
	history: "History",
};

export interface TabContext {
	/** The current run finished with at least one answer. */
	hasResponses: boolean;
	/** Answers that can be ranked against each other. */
	successfulCount: number;
	/** False during blind review: results would name the models. */
	namesShown: boolean;
	earlierRunCount: number;
}

/** Review needs answers; Results needs two to rank and visible names; History needs an earlier run. */
export function availableTabs(context: TabContext): ComparisonTab[] {
	if (!context.hasResponses) return context.earlierRunCount > 0 && context.namesShown ? ["history"] : [];
	const tabs: ComparisonTab[] = ["review"];
	if (context.successfulCount > 1 && context.namesShown) tabs.push("results");
	if (context.earlierRunCount > 0 && context.namesShown) tabs.push("history");
	return tabs;
}

export function parseTabHash(hash: string): ComparisonTab | null {
	const value = hash.replace(/^#/, "");
	return (COMPARISON_TABS as readonly string[]).includes(value) ? (value as ComparisonTab) : null;
}

/**
 * The tab that opens first: the one in the URL if it exists, else Results once there is
 * nothing left to review (every pair rated, or a model already chosen), else Review.
 */
export function defaultTab(
	available: ComparisonTab[],
	state: { fromHash: ComparisonTab | null; allPairsRated: boolean; hasChoice: boolean },
): ComparisonTab | null {
	if (state.fromHash && available.includes(state.fromHash)) return state.fromHash;
	if (available.includes("results") && (state.allPairsRated || state.hasChoice)) return "results";
	return available[0] ?? null;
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
