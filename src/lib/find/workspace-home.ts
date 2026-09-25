import type { ModelMatcherRecord } from "../model-matcher-api";
import { FIND_ROUTES } from "./routes";
import type { WorkspaceEvaluation } from "./types";
import {
	evaluationStatusClass,
	toWorkspaceEvaluationViewModel,
} from "./workspace-evaluation-summary";

export interface WorkspaceHomeDataset {
	_id: string;
	name: string;
	presetId?: string;
}

interface RecommendationLike {
	modelId?: string;
	modelName?: string;
	tier?: string;
}

/** Datasets this scenario actually uses: attached to the workspace or referenced by an evaluation. */
export function datasetsUsedByWorkspace(
	workspaceId: string,
	evaluations: WorkspaceEvaluation[],
	datasets: WorkspaceHomeDataset[],
): WorkspaceHomeDataset[] {
	const usedIds = new Set<string>();
	for (const evaluation of evaluations) {
		if (evaluation.datasetId) usedIds.add(evaluation.datasetId);
		if (evaluation.canonicalDataset?.datasetId) {
			usedIds.add(evaluation.canonicalDataset.datasetId);
		}
	}
	return datasets.filter(
		(dataset) => usedIds.has(dataset._id) || dataset.presetId === workspaceId,
	);
}

/** Most recently accepted champion in this workspace. */
export function latestChampion(
	evaluations: WorkspaceEvaluation[],
): WorkspaceEvaluation | null {
	const withChampion = evaluations.filter((evaluation) => evaluation.championSelection);
	if (withChampion.length === 0) return null;
	return [...withChampion].sort(
		(a, b) =>
			Date.parse(b.championSelection!.acceptedAt) -
			Date.parse(a.championSelection!.acceptedAt),
	)[0];
}

/** Model name from the saved recommendation, when the evaluation still has it. */
export function championModelLabel(evaluation: WorkspaceEvaluation): string | null {
	const modelId = evaluation.championSelection?.modelId;
	const recommendations = evaluation.recommendations?.recommendations;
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

export function championTierLabel(tier: string | undefined): string {
	switch (tier) {
		case "performance":
			return "Performance";
		case "budget":
			return "Budget";
		case "balanced":
			return "Balanced";
		default:
			return tier?.trim() || "Chosen model";
	}
}

export type WorkspaceHomeActivityKind = "match" | "evaluation";

export interface WorkspaceHomeActivity {
	id: string;
	kind: WorkspaceHomeActivityKind;
	kindLabel: "Match" | "Evaluation";
	name: string;
	href: string;
	statusLabel: string;
	statusClass: string;
	at: string;
	inProgress: boolean;
}

export interface WorkspaceHomeActivityLists {
	inProgress: WorkspaceHomeActivity[];
	recent: WorkspaceHomeActivity[];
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

function compareActivity(a: WorkspaceHomeActivity, b: WorkspaceHomeActivity): number {
	const delta = timeValue(b.at) - timeValue(a.at);
	if (delta !== 0) return delta;
	return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

function matchStatusLabel(status: string): string {
	return MATCH_STATUS_LABELS[status] ?? status;
}

function matchActivity(workspaceId: string, match: ModelMatcherRecord): WorkspaceHomeActivity {
	const inProgress = match.status === "queued" || match.status === "running";
	return {
		id: `match:${match._id}`,
		kind: "match",
		kindLabel: "Match",
		name: match.prompt.trim() || "Untitled match",
		href: FIND_ROUTES.workspaceModelMatcherDetail(workspaceId, match._id),
		statusLabel: matchStatusLabel(match.status),
		statusClass: evaluationStatusClass(match.status),
		at: match.completedAt ?? match.createdAt,
		inProgress,
	};
}

function evaluationActivity(
	workspaceId: string,
	evaluation: WorkspaceEvaluation,
): WorkspaceHomeActivity {
	const view = toWorkspaceEvaluationViewModel(workspaceId, evaluation);
	const inProgress =
		view.activeRunCount > 0 ||
		evaluation.status === "queued" ||
		evaluation.status === "running";
	return {
		id: `evaluation:${evaluation._id}`,
		kind: "evaluation",
		kindLabel: "Evaluation",
		name: evaluation.name,
		href: view.primaryActionHref,
		statusLabel: view.statusLabel,
		statusClass: view.statusClass,
		at: evaluation.updatedAt,
		inProgress,
	};
}

/** In-progress work, then the latest settled matches and evaluations. */
export function buildWorkspaceHomeActivity(
	workspaceId: string,
	evaluations: WorkspaceEvaluation[],
	matches: ModelMatcherRecord[],
): WorkspaceHomeActivityLists {
	const items = [
		...matches.map((match) => matchActivity(workspaceId, match)),
		...evaluations.map((evaluation) => evaluationActivity(workspaceId, evaluation)),
	];
	return {
		inProgress: items.filter((item) => item.inProgress).sort(compareActivity),
		recent: items
			.filter((item) => !item.inProgress)
			.sort(compareActivity)
			.slice(0, RECENT_SETTLED_LIMIT),
	};
}

/** Short relative time for activity rows. Falls back to a calendar date after a week. */
export function formatWorkspaceRelativeTime(iso: string, now = Date.now()): string {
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

export function formatWorkspaceHomeDate(iso: string): string {
	const then = Date.parse(iso);
	if (Number.isNaN(then)) return "";
	return new Date(then).toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
	});
}
