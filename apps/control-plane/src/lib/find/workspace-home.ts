import { recordedWinner } from "../model-matcher-runs";
import type { ModelMatcherRecord } from "../model-matcher-api";
import { FIND_ROUTES } from "./routes";
import type { WorkspaceEvaluation } from "./types";
import {
	evaluationStatusClass,
	toWorkspaceEvaluationViewModel,
} from "../features/evaluations/ui/workspace-evaluation-summary";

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
}

/** Sidebar jump list length. The open item is kept even when it is older than this window. */
export const WORKSPACE_JUMP_LIMIT = 5;

const MATCH_TITLE_LIMIT = 80;

/** First line of a match prompt, shortened so a card can use it as a title. */
export function matchDisplayTitle(prompt: string): string {
	const line = prompt
		.split(/\r?\n/)
		.map((part) => part.trim())
		.find((part) => part.length > 0);
	if (!line) return "Untitled match";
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
		name: match.name?.trim() || matchDisplayTitle(match.prompt),
		actionLabel: inProgress ? "View progress" : match.status === "completed" ? "Review results" : "View match",
		href: FIND_ROUTES.workspaceModelMatcherDetail(workspaceId, match._id),
		statusLabel: matchStatusLabel(match.status),
		statusClass: evaluationStatusClass(match.status),
		bestMatchName: recordedWinner(match)?.model.displayName,
		at: match.updatedAt ?? match.completedAt ?? match.createdAt,
		createdAt: match.createdAt,
		creatorLabel: creatorLabel(match.creator),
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
		detailHref: FIND_ROUTES.workspaceEvaluationDetail(workspaceId, evaluation._id),
		actionLabel: view.primaryActionLabel === "View results" ? "View latest results" : view.primaryActionLabel === "Open" ? "View evaluation" : view.primaryActionLabel,
		statusLabel: view.statusLabel,
		statusClass: view.statusClass,
		attentionLabel: view.attentionLabel,
		at: evaluation.updatedAt,
		createdAt: evaluation.createdAt,
		creatorLabel: creatorLabel(evaluation.creator),
		inProgress,
	};
}

/** Active matches and evaluations, newest activity first. Archived rows stay in the libraries. */
export function listWorkspaceWorkItems(
	workspaceId: string,
	evaluations: WorkspaceEvaluation[],
	matches: ModelMatcherRecord[],
): WorkspaceHomeActivity[] {
	const items = [
		...matches
			.filter((match) => !match.archivedAt)
			.map((match) => matchActivity(workspaceId, match)),
		...evaluations
			.filter((evaluation) => evaluation.status !== "archived")
			.map((evaluation) => evaluationActivity(workspaceId, evaluation)),
	];
	return items.sort(compareActivity);
}

/**
 * Newest items for the sidebar. The open evaluation or match stays in the list
 * when it is older than the window.
 */
export function jumpItemsForTarget(
	items: WorkspaceHomeActivity[],
	target: { evaluationId?: string; matchId?: string },
	limit = WORKSPACE_JUMP_LIMIT,
): WorkspaceHomeActivity[] {
	const top = items.slice(0, limit);
	const activeId = target.evaluationId
		? `evaluation:${target.evaluationId}`
		: target.matchId
			? `match:${target.matchId}`
			: "";
	if (!activeId || top.some((item) => item.id === activeId)) return top;
	const current = items.find((item) => item.id === activeId);
	if (!current) return top;
	return [current, ...top];
}

export type WorkspaceWorkFilter = "all" | "matches" | "evaluations";

/** Keep the selected kinds. All leaves the list unchanged. */
export function filterWorkspaceWorkItems(
	items: WorkspaceHomeActivity[],
	filter: WorkspaceWorkFilter,
): WorkspaceHomeActivity[] {
	if (filter === "matches") return items.filter((item) => item.kind === "match");
	if (filter === "evaluations") return items.filter((item) => item.kind === "evaluation");
	return items;
}

/** In-progress work, then the latest settled matches and evaluations. */
export function buildWorkspaceHomeActivity(
	workspaceId: string,
	evaluations: WorkspaceEvaluation[],
	matches: ModelMatcherRecord[],
): WorkspaceHomeActivityLists {
	const items = listWorkspaceWorkItems(workspaceId, evaluations, matches);
	return {
		inProgress: items.filter((item) => item.inProgress),
		recent: items.filter((item) => !item.inProgress).slice(0, RECENT_SETTLED_LIMIT),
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
