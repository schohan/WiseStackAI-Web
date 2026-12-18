/**
 * What each project tab shows first: the next step on each comparison, the comparison and
 * watch filters, what needs a look, and the counts beside the project's tabs.
 */
import type { PromptWatchView } from "../prompt-watch-api";
import type { ProjectBenchmark } from "./types";

export type Tone = "success" | "warning" | "danger" | "info" | "neutral";

/** The badge class for each tone. */
export const TONE_BADGE: Record<Tone, string> = {
	success: "badge--success",
	warning: "badge--warning",
	danger: "badge--danger",
	info: "badge--info",
	neutral: "badge--neutral",
};

/** The fields of a comparison these views read. */
export interface ComparisonLike {
	_id: string;
	status: string;
	winnerInferenceId?: string;
	progress?: { completed: number; total: number };
}

export type ApprovalStatus = "approved" | "in_review" | "changes_requested";

/** The approval of each comparison's model choice, keyed by comparison id. */
export function approvalsByComparison(benchmarks: readonly ProjectBenchmark[]): Map<string, ApprovalStatus> {
	const out = new Map<string, ApprovalStatus>();
	for (const benchmark of benchmarks) {
		if (benchmark.kind !== "decision" || benchmark.approvedModel?.supersededAt) continue;
		const pick = benchmark.approvedModel?.withoutBenchmark ?? benchmark.recommendation?.withoutBenchmark;
		if (!pick) continue;
		const status: ApprovalStatus = benchmark.approvedModel
			? "approved"
			: benchmark.recommendation?.status === "changes_requested"
				? "changes_requested"
				: "in_review";
		out.set(pick.quickCompareId, status);
	}
	return out;
}

/** Comparisons whose model choice has a watch on: its answer, or new models. */
export function watchedComparisons(watches: readonly PromptWatchView[]): Set<string> {
	return new Set(watches.filter((watch) => watch.enabled || watch.newModels?.enabled).map((watch) => watch.quickCompareId));
}

export type NextStepKind = "running" | "failed" | "cancelled" | "choose" | "awaiting" | "changes" | "approved" | "watching" | "chosen";

export interface NextStep {
	kind: NextStepKind;
	label: string;
	tone: Tone;
}

/** What a comparison needs next, or where it stands once nothing is needed. */
export function comparisonNextStep(
	trial: ComparisonLike,
	context: { approval?: ApprovalStatus; watched?: boolean },
): NextStep {
	if (trial.status === "queued" || trial.status === "running") {
		const total = trial.progress?.total ?? 0;
		return { kind: "running", label: total ? `Running ${trial.progress?.completed ?? 0} of ${total}` : "Running", tone: "info" };
	}
	if (trial.status === "failed") return { kind: "failed", label: "Run failed", tone: "danger" };
	if (trial.status === "cancelled") return { kind: "cancelled", label: "Cancelled", tone: "neutral" };
	if (!trial.winnerInferenceId) return { kind: "choose", label: "Choose a model", tone: "warning" };
	if (context.approval === "in_review") return { kind: "awaiting", label: "Awaiting approval", tone: "warning" };
	if (context.approval === "changes_requested") return { kind: "changes", label: "Changes requested", tone: "danger" };
	if (context.approval === "approved") return { kind: "approved", label: context.watched ? "Approved · watching" : "Approved", tone: "success" };
	if (context.watched) return { kind: "watching", label: "Watching", tone: "info" };
	return { kind: "chosen", label: "Model chosen", tone: "neutral" };
}

export type ComparisonFilter = "all" | "needs-choice" | "awaiting" | "watched";

export const COMPARISON_FILTER_LABELS: Record<ComparisonFilter, string> = {
	all: "All",
	"needs-choice": "Needs a choice",
	awaiting: "Awaiting approval",
	watched: "Watched",
};

export function matchesComparisonFilter(filter: ComparisonFilter, step: NextStep, watched: boolean): boolean {
	switch (filter) {
		case "all":
			return true;
		case "needs-choice":
			return step.kind === "choose";
		case "awaiting":
			return step.kind === "awaiting" || step.kind === "changes";
		case "watched":
			return watched;
	}
}

/** Filters worth offering, with their counts: "All" plus any filter that matches something. */
export function comparisonFilterCounts(
	items: readonly { step: NextStep; watched: boolean }[],
): { id: ComparisonFilter; label: string; count: number }[] {
	const filters: ComparisonFilter[] = ["all", "needs-choice", "awaiting", "watched"];
	return filters
		.map((id) => ({ id, label: COMPARISON_FILTER_LABELS[id], count: items.filter((item) => matchesComparisonFilter(id, item.step, item.watched)).length }))
		.filter((option) => option.id === "all" || option.count > 0);
}

/** A case-insensitive match on any of the given texts. */
export function matchesSearch(query: string, texts: readonly (string | null | undefined)[]): boolean {
	const needle = query.trim().toLowerCase();
	if (!needle) return true;
	return texts.some((text) => text?.toLowerCase().includes(needle));
}

/** Show the search box once a list is long enough to need it. */
export const SEARCH_THRESHOLD = 8;

// ---- Watches -------------------------------------------------------------------------------

export type WatchAttention = "answer-changed" | "new-models" | "check-failed";

/** Why a watch needs a look, most important first; empty when it does not. */
export function watchAttention(watch: PromptWatchView): WatchAttention[] {
	const reasons: WatchAttention[] = [];
	const check = watch.lastCheck;
	if (watch.enabled && (watch.openAlert?.outputComparison || (check?.status === "changed" && !check.acceptedAt))) {
		reasons.push("answer-changed");
	}
	if (watch.newModels?.enabled && watch.newModels.found.length > 0) reasons.push("new-models");
	if (watch.enabled && check?.status === "failed") reasons.push("check-failed");
	return reasons;
}

export const WATCH_ATTENTION_LABELS: Record<WatchAttention, string> = {
	"answer-changed": "Answer changed",
	"new-models": "New models found",
	"check-failed": "Check failed",
};

export interface WatchSummary {
	/** Model choices with at least one watch on. */
	watching: number;
	answerChanges: number;
	/** New models found across all watches. */
	newModels: number;
	/** Latest finished answer check, ISO time. */
	lastCheckAt: string | null;
}

export function watchSummary(watches: readonly PromptWatchView[]): WatchSummary {
	let lastCheckAt: string | null = null;
	for (const watch of watches) {
		const at = watch.lastCheck?.finishedAt;
		if (at && (!lastCheckAt || Date.parse(at) > Date.parse(lastCheckAt))) lastCheckAt = at;
	}
	return {
		watching: watches.filter((watch) => watch.enabled || watch.newModels?.enabled).length,
		answerChanges: watches.filter((watch) => watchAttention(watch).includes("answer-changed")).length,
		newModels: watches.reduce((sum, watch) => sum + (watch.newModels?.enabled ? watch.newModels.found.length : 0), 0),
		lastCheckAt,
	};
}

/** Watches that need a look first, then the rest, each group newest first. */
export function sortWatches(watches: readonly PromptWatchView[]): { attention: PromptWatchView[]; rest: PromptWatchView[] } {
	const newest = (a: PromptWatchView, b: PromptWatchView) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt);
	const attention = watches.filter((watch) => watchAttention(watch).length > 0).sort(newest);
	const rest = watches.filter((watch) => watchAttention(watch).length === 0).sort(newest);
	return { attention, rest };
}

// ---- Benchmarks ----------------------------------------------------------------------------

/** A draft to finish, a failed latest run, or results with no approved model yet. */
export function benchmarkNeedsAttention(benchmark: ProjectBenchmark): boolean {
	const latestStatus = benchmark.runs?.[0]?.status;
	return benchmark.status === "draft" || latestStatus === "failed" || (!benchmark.approvedModel && latestStatus === "completed");
}

// ---- Tab counts ----------------------------------------------------------------------------

export interface ProjectTabCounts {
	comparisons?: number;
	/** Watches that need a look; shown as an alert. */
	watchAlerts?: number;
	/** Watches with something on, shown when none needs a look. */
	watches?: number;
	/** Benchmarks that need attention. */
	benchmarks?: number;
}

export function projectTabCounts(input: {
	comparisons?: number | null;
	watches?: readonly PromptWatchView[] | null;
	benchmarks?: readonly ProjectBenchmark[] | null;
}): ProjectTabCounts {
	const counts: ProjectTabCounts = {};
	if (input.comparisons != null) counts.comparisons = input.comparisons;
	if (input.watches) {
		const summary = watchSummary(input.watches);
		counts.watches = summary.watching;
		counts.watchAlerts = input.watches.filter((watch) => watchAttention(watch).length > 0).length;
	}
	if (input.benchmarks) {
		counts.benchmarks = input.benchmarks.filter((benchmark) => benchmark.kind !== "decision" && benchmarkNeedsAttention(benchmark)).length;
	}
	return counts;
}
