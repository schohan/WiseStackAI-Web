import { FIND_ROUTES } from "./routes";
import { getEvaluationProgress } from "./workspace-progress";
import type { WorkspaceEvaluation, WorkspaceProgress } from "./types";

export interface WorkspaceEvaluationViewModel {
	evaluation: WorkspaceEvaluation;
	progress: WorkspaceProgress;
	statusLabel: string;
	statusClass: string;
	scenarioLabel: string;
	modelsLabel: string;
	datasetLabel: string;
	resultsLabel: string;
	reportLabel: string;
	driftLabel: string;
	primaryActionLabel: string;
	primaryActionHref: string;
	attentionLabel: string | null;
	needsAttention: boolean;
	updatedAt: string;
}

export interface WorkspaceEvaluationStats {
	total: number;
	drafts: number;
	running: number;
	completed: number;
	champions: number;
	monitored: number;
	needsAttention: number;
}

const STATUS_LABELS: Record<string, string> = {
	draft: "Draft",
	queued: "Queued",
	running: "Running",
	completed: "Completed",
	failed: "Failed",
	cancelled: "Cancelled",
};

export function evaluationStatusClass(status: string): string {
	switch (status) {
		case "completed":
			return "badge--success";
		case "running":
		case "queued":
			return "badge--info";
		case "failed":
			return "badge--danger";
		case "cancelled":
			return "badge--neutral";
		default:
			return "badge--warning";
	}
}

function modelIdsFor(evaluation: WorkspaceEvaluation): string[] {
	return evaluation.shortlistedModelIds?.length
		? evaluation.shortlistedModelIds
		: (evaluation.modelIds ?? []);
}

function formatCount(count: number, singular: string, plural = `${singular}s`): string {
	return `${count} ${count === 1 ? singular : plural}`;
}

function getPrimaryAction(
	workspaceId: string,
	evaluation: WorkspaceEvaluation,
): { label: string; href: string } {
	const modelIds = modelIdsFor(evaluation);
	if (evaluation.status === "draft") {
		const resumeQuery: Record<string, string> = { evaluationId: evaluation._id };
		if (evaluation.scenarioId) resumeQuery.scenarioId = evaluation.scenarioId;
		if (modelIds.length > 0) {
			return {
				label: "Attach dataset & run",
				href: FIND_ROUTES.workspaceEvaluationNew(workspaceId, resumeQuery),
			};
		}
		return {
			label: "Continue setup",
			href: FIND_ROUTES.workspaceEvaluationNew(workspaceId, resumeQuery),
		};
	}
	if (evaluation.status === "failed" && modelIds.length > 0) {
		return {
			label: "Retry run",
			href: FIND_ROUTES.evaluate(workspaceId, {
				evaluationId: evaluation._id,
				scenarioId: evaluation.scenarioId ?? "",
				modelIds: modelIds.join(","),
			}),
		};
	}
	if (evaluation.status === "running" || evaluation.status === "queued") {
		return {
			label: "View progress",
			href: FIND_ROUTES.workspaceEvaluationResults(workspaceId, evaluation._id),
		};
	}
	if (evaluation.championSelection && evaluation.driftWatch?.enabled) {
		return {
			label: "Review drift",
			href: FIND_ROUTES.workspaceEvaluationResults(workspaceId, evaluation._id),
		};
	}
	if (evaluation.status === "completed") {
		return {
			label: "View results",
			href: FIND_ROUTES.workspaceEvaluationResults(workspaceId, evaluation._id),
		};
	}
	return {
		label: "Open",
		href: FIND_ROUTES.workspaceEvaluationResults(workspaceId, evaluation._id),
	};
}

function getAttentionLabel(evaluation: WorkspaceEvaluation): string | null {
	const modelIds = modelIdsFor(evaluation);
	if (evaluation.status === "failed") return "Run failed";
	if (evaluation.status === "cancelled") return "Run cancelled";
	if (evaluation.status === "draft" && modelIds.length === 0) return "Needs model shortlist";
	if (evaluation.status === "draft" && modelIds.length > 0) return "Ready for dataset";
	if (evaluation.status === "completed" && !evaluation.championSelection) {
		return "Review recommendation";
	}
	if (evaluation.triggeredByDriftAlertId) return "Drift re-evaluation";
	return null;
}

export function toWorkspaceEvaluationViewModel(
	workspaceId: string,
	evaluation: WorkspaceEvaluation,
): WorkspaceEvaluationViewModel {
	const progress = getEvaluationProgress(evaluation);
	const modelIds = modelIdsFor(evaluation);
	const resultCount = evaluation.summary?.modelResults.length ?? 0;
	const recommendationCount = evaluation.recommendations?.recommendations?.length ?? 0;
	const primaryAction = getPrimaryAction(workspaceId, evaluation);
	const attentionLabel = getAttentionLabel(evaluation);

	return {
		evaluation,
		progress,
		statusLabel: STATUS_LABELS[evaluation.status] ?? evaluation.status,
		statusClass: evaluationStatusClass(evaluation.status),
		scenarioLabel: evaluation.scenarioId ?? "No scenario",
		modelsLabel:
			modelIds.length > 0 ? formatCount(modelIds.length, "model") : "No models selected",
		datasetLabel: evaluation.datasetId
			? `Dataset v${evaluation.datasetVersion ?? 1}`
			: evaluation.canonicalDataset
				? `Canonical dataset v${evaluation.canonicalDataset.datasetVersion}`
				: "No dataset attached",
		resultsLabel:
			evaluation.status === "running"
				? evaluation.progress
					? `${evaluation.progress.completed}/${evaluation.progress.total} samples`
					: "Running"
				: evaluation.status === "queued"
					? "Queued"
					: resultCount > 0
						? formatCount(resultCount, "result")
						: evaluation.status === "completed"
							? "Results ready"
							: "No results yet",
		reportLabel:
			recommendationCount > 0
				? formatCount(recommendationCount, "recommendation")
				: evaluation.recommendations?.generatedAt
					? "Report ready"
					: "No report yet",
		driftLabel: evaluation.driftWatch?.enabled
			? `Monitoring${evaluation.driftWatch.types?.length ? ` ${formatCount(evaluation.driftWatch.types.length, "signal")}` : ""}`
			: evaluation.triggeredByDriftAlertId
				? "From drift alert"
				: "Not monitored",
		primaryActionLabel: primaryAction.label,
		primaryActionHref: primaryAction.href,
		attentionLabel,
		needsAttention: attentionLabel != null,
		updatedAt: evaluation.updatedAt,
	};
}

export function summarizeWorkspaceEvaluations(
	evaluations: WorkspaceEvaluation[],
): WorkspaceEvaluationStats {
	const stats: WorkspaceEvaluationStats = {
		total: evaluations.length,
		drafts: 0,
		running: 0,
		completed: 0,
		champions: 0,
		monitored: 0,
		needsAttention: 0,
	};

	for (const evaluation of evaluations) {
		if (evaluation.status === "draft") stats.drafts += 1;
		if (evaluation.status === "running" || evaluation.status === "queued") {
			stats.running += 1;
		}
		if (evaluation.status === "completed") stats.completed += 1;
		if (evaluation.championSelection) stats.champions += 1;
		if (evaluation.driftWatch?.enabled) stats.monitored += 1;
		if (getAttentionLabel(evaluation)) stats.needsAttention += 1;
	}

	return stats;
}

export function sortWorkspaceEvaluationViewModels(
	viewModels: WorkspaceEvaluationViewModel[],
): WorkspaceEvaluationViewModel[] {
	const statusWeight: Record<string, number> = {
		failed: 0,
		running: 1,
		queued: 1,
		draft: 2,
		completed: 3,
		cancelled: 4,
	};
	return [...viewModels].sort((a, b) => {
		const statusDelta =
			(statusWeight[a.evaluation.status] ?? 5) -
			(statusWeight[b.evaluation.status] ?? 5);
		if (statusDelta !== 0) return statusDelta;
		return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
	});
}
