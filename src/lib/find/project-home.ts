import { recordedWinner } from "../quick-compare-runs";
import type { QuickCompareRecord } from "../quick-compare-api";
import { FIND_ROUTES } from "./routes";
import { scenarioLabel } from "./scenario-label";
import { isCurrentApproval, scenarioKey } from "./approval-scope";
import type { ProjectBenchmark } from "./types";
import {
	benchmarkStatusClass,
	toProjectBenchmarkViewModel,
} from "../features/benchmarks/ui/project-benchmark-summary";

export interface ProjectHomeDataset {
	_id: string;
	name: string;
	projectId?: string;
}

interface RecommendationLike {
	modelId?: string;
	modelName?: string;
	tier?: string;
}

/** Datasets this scenario actually uses: attached to the project or referenced by a benchmark. */
export function datasetsUsedByProject(
	projectId: string,
	benchmarks: ProjectBenchmark[],
	datasets: ProjectHomeDataset[],
): ProjectHomeDataset[] {
	const usedIds = new Set<string>();
	for (const benchmark of benchmarks) {
		if (benchmark.datasetId) usedIds.add(benchmark.datasetId);
		if (benchmark.canonicalDataset?.datasetId) {
			usedIds.add(benchmark.canonicalDataset.datasetId);
		}
	}
	return datasets.filter(
		(dataset) => usedIds.has(dataset._id) || dataset.projectId === projectId,
	);
}

/** Model name from the saved recommendation, when the benchmark still has it. */
export function approvedModelModelLabel(benchmark: ProjectBenchmark): string | null {
	const modelId = benchmark.approvedModel?.modelId;
	const recommendations = benchmark.recommendations?.recommendations;
	if (modelId && Array.isArray(recommendations)) {
		for (const entry of recommendations) {
			if (!entry || typeof entry !== "object") continue;
			const recommendation = entry as RecommendationLike;
			if (recommendation.modelId === modelId && recommendation.modelName) {
				return recommendation.modelName;
			}
		}
	}
	return null;
}

export function approvedModelTierLabel(tier: string | undefined): string {
	switch (tier) {
		case "performance":
			return "Performance";
		case "budget":
			return "Budget";
		case "balanced":
			return "Balanced";
		case "manual":
			return "No benchmark";
		default:
			return tier?.trim() || "Approved model";
	}
}

export type ProjectHomeActivityKind = "match" | "benchmark";

export interface ProjectHomeActivity {
	id: string;
	kind: ProjectHomeActivityKind;
	kindLabel: "Quick Compare" | "Benchmark";
	name: string;
	href: string;
	detailHref?: string;
	actionLabel?: string;
	statusLabel: string;
	statusClass: string;
	bestMatchName?: string;
	attentionLabel?: string | null;
	/** When the work last changed. */
	at: string;
	createdAt: string;
	creatorLabel: string | null;
	inProgress: boolean;
	/** Scenario the work tests; null is General (a Quick Compare with no scenario, or an older benchmark). */
	scenarioId: string | null;
}

/** Sidebar jump list length. The open item is kept even when it is older than this window. */
export const PROJECT_JUMP_LIMIT = 5;

const MATCH_TITLE_LIMIT = 80;

/** First line of a match prompt, shortened so a card can use it as a title. */
export function matchDisplayTitle(prompt: string): string {
	const line = prompt
		.split(/\r?\n/)
		.map((part) => part.trim())
		.find((part) => part.length > 0);
	if (!line) return "Untitled Quick Compare";
	const compact = line.replace(/\s+/g, " ");
	if (compact.length <= MATCH_TITLE_LIMIT) return compact;
	return `${compact.slice(0, MATCH_TITLE_LIMIT - 1).trimEnd()}…`;
}

export function creatorLabel(
	creator?: { name: string | null; email: string | null } | null,
): string | null {
	const name = creator?.name?.trim();
	if (name) return name;
	const email = creator?.email?.trim();
	return email || null;
}

export interface ProjectHomeActivityLists {
	inProgress: ProjectHomeActivity[];
	recent: ProjectHomeActivity[];
}

const RECENT_SETTLED_LIMIT = 8;

const MATCH_STATUS_LABELS: Record<string, string> = {
	queued: "Queued",
	running: "Running",
	completed: "Completed",
	failed: "Failed",
	cancelled: "Cancelled",
};

function timeValue(iso: string): number {
	const value = Date.parse(iso);
	return Number.isNaN(value) ? 0 : value;
}

function compareActivity(a: ProjectHomeActivity, b: ProjectHomeActivity): number {
	const delta = timeValue(b.at) - timeValue(a.at);
	if (delta !== 0) return delta;
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function matchStatusLabel(status: string): string {
	return MATCH_STATUS_LABELS[status] ?? status;
}

function matchActivity(projectId: string, match: QuickCompareRecord): ProjectHomeActivity {
	const inProgress = match.status === "queued" || match.status === "running";
	return {
		id: `match:${match._id}`,
		kind: "match",
		kindLabel: "Quick Compare",
		name: match.name?.trim() || matchDisplayTitle(match.prompt),
		actionLabel: inProgress ? "View progress" : match.status === "completed" ? "Review results" : "View Quick Compare",
		href: FIND_ROUTES.projectQuickCompareDetail(projectId, match._id),
		statusLabel: matchStatusLabel(match.status),
		statusClass: benchmarkStatusClass(match.status),
		bestMatchName: recordedWinner(match)?.model.displayName,
		at: match.updatedAt ?? match.completedAt ?? match.createdAt,
		createdAt: match.createdAt,
		creatorLabel: creatorLabel(match.creator),
		inProgress,
		scenarioId: match.scenarioId ?? null,
	};
}

function benchmarkActivity(
	projectId: string,
	benchmark: ProjectBenchmark,
): ProjectHomeActivity {
	const view = toProjectBenchmarkViewModel(projectId, benchmark);
	const inProgress =
		view.activeRunCount > 0 ||
		benchmark.status === "queued" ||
		benchmark.status === "running";
	return {
		id: `benchmark:${benchmark._id}`,
		kind: "benchmark",
		kindLabel: "Benchmark",
		name: benchmark.name,
		href: view.primaryActionHref,
		detailHref: FIND_ROUTES.projectBenchmarkDetail(projectId, benchmark._id),
		actionLabel: view.primaryActionLabel === "View results" ? "View latest results" : view.primaryActionLabel === "Open" ? "View benchmark" : view.primaryActionLabel,
		statusLabel: view.statusLabel,
		statusClass: view.statusClass,
		attentionLabel: view.attentionLabel,
		at: benchmark.updatedAt,
		createdAt: benchmark.createdAt,
		creatorLabel: creatorLabel(benchmark.creator),
		inProgress,
		scenarioId: benchmark.scenarioId ?? null,
	};
}

/** Active matches and benchmarks, newest activity first. Archived rows stay in the libraries. */
export function listProjectWorkItems(
	projectId: string,
	benchmarks: ProjectBenchmark[],
	matches: QuickCompareRecord[],
): ProjectHomeActivity[] {
	const items = [
		...matches
			.filter((match) => !match.archivedAt)
			.map((match) => matchActivity(projectId, match)),
		...benchmarks
			// A decision made without a benchmark lives on Decide, not in the benchmark work list.
			.filter((benchmark) => benchmark.status !== "archived" && benchmark.kind !== "decision")
			.map((benchmark) => benchmarkActivity(projectId, benchmark)),
	];
	return items.sort(compareActivity);
}

/**
 * Newest items for the sidebar. The open benchmark or match stays in the list
 * when it is older than the window.
 */
export function jumpItemsForTarget(
	items: ProjectHomeActivity[],
	target: { benchmarkId?: string; matchId?: string },
	limit = PROJECT_JUMP_LIMIT,
): ProjectHomeActivity[] {
	const top = items.slice(0, limit);
	const activeId = target.benchmarkId
		? `benchmark:${target.benchmarkId}`
		: target.matchId
			? `match:${target.matchId}`
			: "";
	if (!activeId || top.some((item) => item.id === activeId)) return top;
	const current = items.find((item) => item.id === activeId);
	if (!current) return top;
	return [current, ...top];
}

export type ProjectWorkFilter = "all" | "matches" | "benchmarks";

/** Keep the selected kinds. All leaves the list unchanged. */
export function filterProjectWorkItems(
	items: ProjectHomeActivity[],
	filter: ProjectWorkFilter,
): ProjectHomeActivity[] {
	if (filter === "matches") return items.filter((item) => item.kind === "match");
	if (filter === "benchmarks") return items.filter((item) => item.kind === "benchmark");
	return items;
}

export interface ProjectScenarioGroup {
	scenarioId: string | null;
	label: string;
	/** The scenario's current approval (one per project and scenario). */
	approved: { modelName: string; tierLabel: string; benchmarkId: string } | null;
	items: ProjectHomeActivity[];
}

/**
 * Work grouped by the scenario it tests. Groups keep the order of their newest item, and items keep
 * the order they came in. Each group carries the newest approval among its benchmarks.
 */
export function groupProjectWorkByScenario(
	items: ProjectHomeActivity[],
	benchmarks: ProjectBenchmark[],
): ProjectScenarioGroup[] {
	const groups = new Map<string, ProjectScenarioGroup>();
	for (const item of items) {
		const key = item.scenarioId ?? "";
		let group = groups.get(key);
		if (!group) {
			group = { scenarioId: item.scenarioId, label: scenarioLabel(item.scenarioId), approved: null, items: [] };
			groups.set(key, group);
		}
		group.items.push(item);
	}
	for (const group of groups.values()) {
		const latest = benchmarks
			.filter((benchmark) => (benchmark.scenarioId || null) === group.scenarioId && isCurrentApproval(benchmark.approvedModel) && benchmark.status !== "archived")
			.sort((a, b) => timeValue(b.approvedModel!.acceptedAt) - timeValue(a.approvedModel!.acceptedAt))[0];
		if (latest?.approvedModel) {
			group.approved = {
				modelName: latest.approvedModel.withoutBenchmark?.modelName || approvedModelModelLabel(latest) || latest.approvedModel.modelId,
				tierLabel: approvedModelTierLabel(latest.approvedModel.tier),
				benchmarkId: latest._id,
			};
		}
	}
	return [...groups.values()];
}

export interface ScenarioApprovals {
	scenarioId: string | null;
	label: string;
	/** The approval that stands for this scenario, if any. */
	current: ProjectBenchmark | null;
	/** Approvals a later one replaced, newest first. */
	replaced: ProjectBenchmark[];
}

/**
 * Approvals grouped by scenario: one current approval each, then the ones it replaced. Scenarios
 * are ordered by their newest approval. Archived records are left out.
 */
export function groupApprovalsByScenario(benchmarks: ProjectBenchmark[]): ScenarioApprovals[] {
	const groups = new Map<string, ScenarioApprovals>();
	const approved = benchmarks
		.filter((benchmark) => benchmark.approvedModel && benchmark.status !== "archived")
		.sort((a, b) => approvalTime(b) - approvalTime(a));
	for (const benchmark of approved) {
		const key = scenarioKey(benchmark.scenarioId);
		let group = groups.get(key);
		if (!group) {
			group = { scenarioId: benchmark.scenarioId || null, label: scenarioLabel(benchmark.scenarioId), current: null, replaced: [] };
			groups.set(key, group);
		}
		if (isCurrentApproval(benchmark.approvedModel) && !group.current) group.current = benchmark;
		else group.replaced.push(benchmark);
	}
	return [...groups.values()];
}

function approvalTime(benchmark: ProjectBenchmark): number {
	return timeValue(benchmark.approvedModel?.acceptedAt ?? "");
}

/** In-progress work, then the latest settled matches and benchmarks. */
export function buildProjectHomeActivity(
	projectId: string,
	benchmarks: ProjectBenchmark[],
	matches: QuickCompareRecord[],
): ProjectHomeActivityLists {
	const items = listProjectWorkItems(projectId, benchmarks, matches);
	return {
		inProgress: items.filter((item) => item.inProgress),
		recent: items.filter((item) => !item.inProgress).slice(0, RECENT_SETTLED_LIMIT),
	};
}

/** Short relative time for activity rows. Falls back to a calendar date after a week. */
export function formatProjectRelativeTime(iso: string, now = Date.now()): string {
	const then = Date.parse(iso);
	if (Number.isNaN(then)) return "";
	const seconds = Math.floor((now - then) / 1000);
	if (seconds < 60) return "just now";
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours}h ago`;
	const days = Math.floor(hours / 24);
	if (days < 7) return `${days}d ago`;
	return new Date(then).toLocaleDateString("en-US", { month: "short", day: "numeric" });
}

export function formatProjectHomeDate(iso: string): string {
	const then = Date.parse(iso);
	if (Number.isNaN(then)) return "";
	return new Date(then).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}
