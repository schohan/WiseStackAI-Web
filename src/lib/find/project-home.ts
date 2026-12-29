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

/** The approved model's name: from the recommendation, the approved run, or the approval itself. Never an id. */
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
	for (const run of benchmark.runs ?? []) {
		const snapshot = run.modelSnapshots?.find((model) => model.modelId === modelId);
		if (snapshot) return snapshot.displayName;
	}
	return benchmark.approvedModel?.withoutBenchmark?.modelName ?? null;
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
			return "No dataset test";
		default:
			return tier?.trim() || "Approved model";
	}
}

const MATCH_TITLE_LIMIT = 80;

/** First line of a match prompt, shortened so a card can use it as a title. */
export function matchDisplayTitle(prompt: string): string {
	const line = prompt
		.split(/\r?\n/)
		.map((part) => part.trim())
		.find((part) => part.length > 0);
	if (!line) return "Untitled comparison";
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

function timeValue(iso: string): number {
	const value = Date.parse(iso);
	return Number.isNaN(value) ? 0 : value;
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
