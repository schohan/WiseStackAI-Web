/**
 * What the project tabs share: badge tones, search, which watches need a look, and the counts
 * beside the tabs. The rows of Model Comparison are in comparison-list.ts.
 */
import type { DriftAlertView } from "../drift-alerts";
import type { PromptWatchView } from "../prompt-watch-api";
import { isCurrentApproval } from "./approval-scope";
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

/** Comparisons whose model choice has a watch on: its answer, or new models. */
export function watchedComparisons(watches: readonly PromptWatchView[]): Set<string> {
	return new Set(watches.filter((watch) => watch.enabled || watch.newModels?.enabled).map((watch) => watch.quickCompareId));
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

export type WatchAttention = "answer-changed" | "new-models" | "check-failed" | "check-skipped";

/** Why a watch needs a look, most important first; empty when it does not. */
export function watchAttention(watch: PromptWatchView): WatchAttention[] {
	const reasons: WatchAttention[] = [];
	const check = watch.lastCheck;
	if (watch.enabled && (watch.openAlert?.outputComparison || (check?.status === "changed" && !check.acceptedAt))) {
		reasons.push("answer-changed");
	}
	if (watch.newModels?.enabled && watch.newModels.found.length > 0) reasons.push("new-models");
	if (watch.enabled && check?.status === "failed") reasons.push("check-failed");
	if (watch.enabled && check?.status === "skipped") reasons.push("check-skipped");
	return reasons;
}

export const WATCH_ATTENTION_LABELS: Record<WatchAttention, string> = {
	"answer-changed": "Answer changed",
	"new-models": "New models found",
	"check-failed": "Check failed",
	"check-skipped": "Check skipped",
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

/** Approved models the Watches page lists: current approvals on benchmarks that aren't archived. */
export function currentApprovals(benchmarks: readonly ProjectBenchmark[]): ProjectBenchmark[] {
	return benchmarks.filter((benchmark) => !benchmark.archivedAt && isCurrentApproval(benchmark.approvedModel));
}

/** Whether an alert is about this benchmark's approved model; one turned on from a run names the run. */
export function isApprovalAlert(benchmark: ProjectBenchmark, alert: Pick<DriftAlertView, "benchmarkId">): boolean {
	return alert.benchmarkId !== undefined
		&& (alert.benchmarkId === benchmark._id || Boolean(benchmark.runs?.some((run) => run._id === alert.benchmarkId)));
}

/** An approved model needs a look while one of its alerts is new; acknowledging it is enough. */
export function approvalNeedsLook(benchmark: ProjectBenchmark, alerts: readonly DriftAlertView[]): boolean {
	return alerts.some((alert) => alert.status === "new" && isApprovalAlert(benchmark, alert));
}

// ---- Tab counts ----------------------------------------------------------------------------

export interface ProjectTabCounts {
	/** Rows on Model Comparison: comparisons, and dataset tests with none. */
	comparisons?: number;
	/** Watches that need a look; shown as an alert. */
	watchAlerts?: number;
	/** Watches with something on, shown when none needs a look. */
	watches?: number;
}

export function projectTabCounts(input: {
	comparisons?: number | null;
	watches?: readonly PromptWatchView[] | null;
	benchmarks?: readonly ProjectBenchmark[] | null;
	/** Open alerts on approved models. */
	approvedAlerts?: readonly DriftAlertView[] | null;
}): ProjectTabCounts {
	const counts: ProjectTabCounts = {};
	if (input.comparisons != null) counts.comparisons = input.comparisons;
	if (input.watches || input.approvedAlerts) {
		const watches = input.watches ?? [];
		const approved = currentApprovals(input.benchmarks ?? []);
		counts.watches = watchSummary(watches).watching + approved.filter((benchmark) => benchmark.driftWatch?.enabled).length;
		counts.watchAlerts = watches.filter((watch) => watchAttention(watch).length > 0).length
			+ approved.filter((benchmark) => approvalNeedsLook(benchmark, input.approvedAlerts ?? [])).length;
	}
	return counts;
}
